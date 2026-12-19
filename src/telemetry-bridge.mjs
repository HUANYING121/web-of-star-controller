import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const DEFAULT_PROTO = path.join(ROOT, 'starcitizen-sdk-sc-5.0.4', 'crates', 'sc-telemetry-proto', 'proto', 'sc', 'game', 'telemetry', 'v1', 'api.proto');

const GRPC_CODES = {
  0: 'OK', 1: 'CANCELLED', 2: 'UNKNOWN', 3: 'INVALID_ARGUMENT', 4: 'DEADLINE_EXCEEDED',
  5: 'NOT_FOUND', 6: 'ALREADY_EXISTS', 7: 'PERMISSION_DENIED', 8: 'RESOURCE_EXHAUSTED',
  9: 'FAILED_PRECONDITION', 10: 'ABORTED', 11: 'OUT_OF_RANGE', 12: 'UNIMPLEMENTED',
  13: 'INTERNAL', 14: 'UNAVAILABLE', 15: 'DATA_LOSS', 16: 'UNAUTHENTICATED',
};

const TRIGGER_STATUSES = [
  'unspecified', 'ok', 'unknown_action', 'map_inactive', 'rate_limited', 'failed',
  'hold_not_allowed', 'filtered',
];

export const STALE_AFTER_MS = 5000;

const CONTENT_SECTIONS = ['vehicle', 'weapons', 'events', 'actor', 'force_feedback', 'turret'];

function stableJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  return `{${Object.keys(value).sort().filter((key) => value[key] !== undefined)
    .map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
}

function inPlay(frame) {
  const game = frame?.game;
  if (!game) return true;
  if (game.menu_open === true) return false;
  const state = game.state;
  return state === 3 || state === '3' || state === 'GAME_STATE_IN_GAME' || state === 'IN_GAME';
}

function frameIdentity(frame) {
  const sequence = frame?.header?.sequence;
  if (sequence !== undefined && sequence !== null) return `sequence:${String(sequence)}`;
  const hash = createHash('sha256');
  for (const section of CONTENT_SECTIONS) {
    const value = frame?.[section];
    hash.update(`${section}:${value === undefined || value === null ? 'absent' : 'present'}:`);
    if (value !== undefined && value !== null) hash.update(stableJson(value));
    hash.update('\0');
  }
  return `content:${hash.digest('hex')}`;
}

/** Detects a stream that keeps its last frame alive without producing new game state. */
export class StreamFreshness {
  constructor({ staleAfterMs = STALE_AFTER_MS } = {}) {
    if (!Number.isFinite(staleAfterMs) || staleAfterMs <= 0) throw new TypeError('staleAfterMs must be positive');
    this.staleAfterMs = staleAfterMs;
    this.reset();
  }

  observe(frame, now) {
    if (!inPlay(frame)) return this.reset();
    const identity = frameIdentity(frame);
    if (identity !== this._identity) {
      const changed = this._stale;
      this._identity = identity;
      this._since = now;
      this._lastFrameAt = now;
      this._stale = false;
      this._staleSince = null;
      return changed;
    }
    this._lastFrameAt = now;
    return this.poll(now);
  }

  poll(now) {
    if (this._identity === null || this._stale) return false;
    if (now - this._since < this.staleAfterMs) return false;
    this._stale = true;
    this._staleSince = now;
    return true;
  }

  reset() {
    const changed = this._stale;
    this._identity = null;
    this._since = null;
    this._lastFrameAt = null;
    this._stale = false;
    this._staleSince = null;
    return changed;
  }

  get stale() { return this._stale; }
  get staleSince() { return this._staleSince; }
  get lastFrameAt() { return this._lastFrameAt; }
}

function codedError(code, message = '') {
  const error = new Error(message || code);
  error.code = code;
  return error;
}

function grpcCode(error) {
  if (typeof error?.code === 'string') {
    const key = error.code.toUpperCase();
    if (Object.values(GRPC_CODES).includes(key)) return key;
  }
  if (Number.isInteger(error?.code)) return GRPC_CODES[error.code] || 'UNKNOWN';
  return 'UNKNOWN';
}

function normalizeEndpoint(input) {
  if (typeof input !== 'string') throw codedError('INVALID_ENDPOINT');
  const value = input.trim();
  const match = /^(localhost|127\.0\.0\.1|\[::1\]|::1):(\d{1,5})$/.exec(value);
  if (!match) throw codedError('INVALID_ENDPOINT');
  const port = Number(match[2]);
  if (port < 1024 || port > 65535) throw codedError('INVALID_ENDPOINT');
  return `${match[1] === '::1' ? '[::1]' : match[1]}:${port}`;
}

function normalizePassphrase(input) {
  if (typeof input !== 'string') throw codedError('INVALID_PASSPHRASE');
  const value = input.trim();
  if (!value || value.length > 128 || !/^[\x20-\x7e]+$/.test(value)) throw codedError('INVALID_PASSPHRASE');
  return value;
}

function triggerStatusName(value) {
  if (typeof value === 'number') return TRIGGER_STATUSES[value] || 'unspecified';
  const raw = String(value || '').replace(/^TRIGGER_GAME_ACTION_STATUS_/, '').toLowerCase();
  return TRIGGER_STATUSES.includes(raw) ? raw : 'unspecified';
}

export class TelemetryBridge extends EventEmitter {
  constructor({ protoPath = DEFAULT_PROTO, now = () => Date.now(), staleAfterMs = STALE_AFTER_MS } = {}) {
    super();
    this._now = now;
    this._freshness = new StreamFreshness({ staleAfterMs });
    this._generation = 0;
    this._revision = 0;
    this._client = null;
    this._stream = null;
    this._retryTimer = null;
    this._retryWake = null;
    this._passphrase = null;
    this._inflight = new Set();
    this._resetPublic();

    const protoRoot = path.resolve(path.dirname(protoPath), '..', '..', '..', '..');
    const loaded = protoLoader.loadSync(protoPath, {
      includeDirs: [protoRoot],
      keepCase: true,
      longs: String,
      enums: String,
      defaults: false,
      oneofs: false,
      arrays: true,
      objects: true,
      json: true,
    });
    const definition = grpc.loadPackageDefinition(loaded);
    this._Service = definition.sc.game.telemetry.v1.GameTelemetryService;
  }

  _resetPublic() {
    this._status = 'disconnected';
    this._statusDetail = null;
    this._endpoint = null;
    this._connectedAt = null;
    this._receivedAt = null;
    this._frameCount = 0;
    this._telemetryHz = 0;
    this._frameTimes = [];
    this._lastSequence = null;
    this._frame = null;
    this._actions = null;
    this._actionListState = 'idle';
    this._actionError = null;
    this._triggerLog = [];
    this._nextLogId = 1;
    this._contract = null;
  }

  snapshot() {
    const contract = this._contract;
    return {
      revision: this._revision,
      now: this._now(),
      status: this._status,
      statusDetail: this._statusDetail,
      endpoint: this._endpoint,
      connectedAt: this._connectedAt,
      receivedAt: this._receivedAt,
      stale: this._freshness.stale,
      staleSince: this._freshness.staleSince,
      frameCount: this._frameCount,
      telemetryHz: this._telemetryHz,
      lastSequence: this._lastSequence,
      frame: this._frame,
      actions: this._actions ? this._actions.map((action) => ({ ...action })) : null,
      actionListState: this._actionListState,
      actionError: this._actionError,
      contractPending: Boolean(contract && (!contract.details || contract.detailsRevision !== contract.revision)),
      triggerLog: this._triggerLog.map((entry) => ({ ...entry })),
    };
  }

  _touch() {
    this._revision += 1;
    this.emit('change');
  }

  _setStatus(status, detail = null) {
    if (this._status === status && this._statusDetail === detail) return;
    this._status = status;
    this._statusDetail = detail;
    if (status !== 'live') this._freshness.reset();
    this._touch();
  }

  _safeDetail(error) {
    let text = String(error?.details || error?.message || error || 'unknown').replace(/\s+/g, ' ').trim();
    if (this._passphrase) text = text.split(this._passphrase).join('[redacted]');
    return text.slice(0, 240) || null;
  }

  _metadata() {
    const metadata = new grpc.Metadata();
    metadata.set('authorization', `Bearer ${this._passphrase}`);
    return metadata;
  }

  _newClient() {
    return new this._Service(this._endpoint, grpc.credentials.createInsecure(), {
      'grpc.enable_http_proxy': 0,
      'grpc.keepalive_time_ms': 30_000,
      'grpc.keepalive_timeout_ms': 8_000,
      'grpc.keepalive_permit_without_calls': 1,
    });
  }

  _unary(method, request, timeoutMs) {
    const client = this._client;
    if (!client) return Promise.reject(codedError('NOT_CONNECTED'));
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error, response) => {
        if (settled) return;
        settled = true;
        if (error) reject(error);
        else resolve(response || {});
      };
      try {
        client[method](request, this._metadata(), { deadline: new Date(this._now() + timeoutMs) }, finish);
      } catch (error) {
        finish(error);
      }
    });
  }

  _cancelTimersAndCalls() {
    if (this._retryTimer) clearTimeout(this._retryTimer);
    this._retryTimer = null;
    if (this._retryWake) this._retryWake();
    this._retryWake = null;
    const stream = this._stream;
    const client = this._client;
    this._stream = null;
    this._client = null;
    if (stream) {
      try { stream.cancel(); } catch { /* already closed */ }
    }
    if (client) {
      try { client.close(); } catch { /* already closed */ }
    }
  }

  async connect(endpoint, passphrase) {
    const normalizedEndpoint = normalizeEndpoint(endpoint);
    const normalizedPassphrase = normalizePassphrase(passphrase);
    this._generation += 1;
    this._cancelTimersAndCalls();
    this._passphrase = normalizedPassphrase;
    this._endpoint = normalizedEndpoint;
    this._connectedAt = null;
    this._freshness.reset();
    this._receivedAt = null;
    this._frameCount = 0;
    this._telemetryHz = 0;
    this._frameTimes = [];
    this._lastSequence = null;
    this._frame = null;
    this._actions = null;
    this._actionListState = 'loading';
    this._actionError = null;
    this._contract = null;
    this._inflight.clear();
    this._status = 'connecting';
    this._statusDetail = null;
    this._touch();
    const generation = this._generation;
    queueMicrotask(() => { this._run(generation).catch(() => { /* handled inside */ }); });
  }

  async disconnect() {
    this._generation += 1;
    this._cancelTimersAndCalls();
    this._passphrase = null;
    this._connectedAt = null;
    this._freshness.reset();
    this._receivedAt = null;
    this._frameCount = 0;
    this._telemetryHz = 0;
    this._frameTimes = [];
    this._lastSequence = null;
    this._frame = null;
    this._actions = null;
    this._actionListState = 'idle';
    this._actionError = null;
    this._contract = null;
    this._inflight.clear();
    this._status = 'disconnected';
    this._statusDetail = null;
    this._touch();
  }

  _wait(delay, generation) {
    if (generation !== this._generation) return Promise.resolve();
    return new Promise((resolve) => {
      this._retryWake = resolve;
      this._retryTimer = setTimeout(() => {
        this._retryTimer = null;
        this._retryWake = null;
        resolve();
      }, delay);
    });
  }

  async _run(generation) {
    let attempt = 0;
    while (generation === this._generation) {
      this._actions = null;
      this._actionListState = 'loading';
      this._actionError = null;
      this._setStatus('connecting');
      const started = this._now();
      let failureCode = 'UNAVAILABLE';
      let failureDetail = null;
      try {
        await this._session(generation);
        if (generation !== this._generation) return;
        failureCode = 'UNAVAILABLE';
        failureDetail = 'stream_ended';
      } catch (error) {
        if (generation !== this._generation) return;
        failureCode = error?.__bridgeCode || grpcCode(error);
        failureDetail = this._safeDetail(error);
      }
      if (generation !== this._generation) return;

      // A stream needs its own client when it ends or fails. Never reuse a broken channel.
      const oldStream = this._stream;
      const oldClient = this._client;
      this._stream = null;
      this._client = null;
      if (oldStream) { try { oldStream.cancel(); } catch { /* closed */ } }
      if (oldClient) { try { oldClient.close(); } catch { /* closed */ } }
      this._actions = null;
      this._frameTimes = [];
      this._telemetryHz = 0;
      this._freshness.reset();

      if (failureCode === 'UNAUTHENTICATED') {
        this._actionListState = 'error';
        this._actionError = 'unauthenticated';
        this._setStatus('unauthenticated', failureDetail);
        return;
      }
      if (failureCode === 'RESOURCE_EXHAUSTED') {
        this._actionListState = 'error';
        this._actionError = 'resource_exhausted';
        this._setStatus('resource_exhausted', failureDetail);
        await this._wait(Math.max(1000, Math.min(500 * 2 ** attempt, 5000)), generation);
        attempt += 1;
        continue;
      }
      const transient = ['UNAVAILABLE', 'DEADLINE_EXCEEDED', 'UNKNOWN', 'INTERNAL', 'CANCELLED', 'ABORTED', 'UNAVAILABLE'];
      if (transient.includes(failureCode)) {
        this._actionListState = 'error';
        this._actionError = failureCode.toLowerCase();
        this._setStatus('unavailable', failureDetail);
      } else {
        this._actionListState = 'error';
        this._actionError = failureCode.toLowerCase();
        this._setStatus('error', failureDetail);
      }
      if (this._now() - started >= 1000) attempt = 0;
      const delay = Math.min(500 * 2 ** attempt, 5000);
      attempt += 1;
      await this._wait(delay, generation);
    }
  }

  async _session(generation) {
    this._client = this._newClient();
    let listResponse;
    try {
      listResponse = await this._unary('listTriggerableActions', {}, 3500);
    } catch (error) {
      if (generation === this._generation) {
        const code = grpcCode(error);
        if (code === 'DEADLINE_EXCEEDED' && !error.details) error.details = 'allowlist_timeout';
      }
      throw error;
    }
    if (generation !== this._generation) return;
    this._actions = Array.isArray(listResponse.actions)
      ? listResponse.actions.map((item) => ({
          action_name: String(item.action_name || ''),
          category: String(item.category || ''),
          holdable: Boolean(item.holdable),
        })).filter((item) => item.action_name)
      : [];
    this._actionListState = 'ready';
    this._actionError = null;
    this._connectedAt = this._now();
    this._setStatus('waiting');

    await new Promise((resolve, reject) => {
      let settled = false;
      let stream;
      try {
        stream = this._client.telemetryStream({}, this._metadata());
      } catch (error) {
        reject(error);
        return;
      }
      this._stream = stream;
      stream.on('data', (frame) => {
        if (generation !== this._generation || settled) return;
        try {
          this._absorbFrame(frame);
        } catch (error) {
          if (!settled) {
            settled = true;
            reject(Object.assign(codedError('INTERNAL', 'frame_processing_failed'), { __bridgeCode: 'INTERNAL' }));
          }
        }
      });
      stream.on('error', (error) => {
        if (settled) return;
        settled = true;
        reject(error);
      });
      stream.on('end', () => {
        if (settled) return;
        settled = true;
        resolve();
      });
    });
  }

  _absorbFrame(frame) {
    const now = this._now();
    this._absorbContract(frame);
    this._frame = frame;
    this._receivedAt = now;
    this._frameCount += 1;
    this._lastSequence = frame.header?.sequence != null ? String(frame.header.sequence) : null;
    this._frameTimes.push(now);
    if (this._frameTimes.length > 21) this._frameTimes.shift();
    if (this._frameTimes.length >= 2) {
      const span = this._frameTimes[this._frameTimes.length - 1] - this._frameTimes[0];
      if (span > 0) this._telemetryHz = Math.round(((this._frameTimes.length - 1) / span) * 10_000) / 10;
    }
    if (this._status !== 'live') {
      this._status = 'live';
      this._statusDetail = null;
    }
    this._freshness.observe(frame, now);
    this._touch();
  }

  /** Advances time-based freeze detection even when no new stream callbacks arrive. */
  pollFreshness(now = this._now()) {
    if (this._status !== 'live' || !this._freshness.poll(now)) return false;
    this._touch();
    return true;
  }

  _absorbContract(frame) {
    const tracked = frame.actor?.state?.tracked_contract;
    const revision = tracked ? Number(tracked.revision) : 0;
    if (!tracked || !Number.isFinite(revision) || revision === 0) {
      this._contract = null;
      return;
    }
    if (tracked.details) {
      this._contract = { revision, details: tracked.details, detailsRevision: revision };
      return;
    }
    if (!this._contract) {
      this._contract = { revision, details: null, detailsRevision: 0 };
    } else if (this._contract.revision !== revision) {
      // The game sends details once per revision; until the new ones arrive the SDK keeps the old ones.
      this._contract.revision = revision;
    }
    if (this._contract.details) tracked.details = this._contract.details;
  }

  async refreshActions() {
    if (!this._client || !['waiting', 'live'].includes(this._status)) throw codedError('NOT_CONNECTED');
    this._actionListState = 'loading';
    this._actionError = null;
    this._touch();
    try {
      const response = await this._unary('listTriggerableActions', {}, 3500);
      if (!this._client) throw codedError('NOT_CONNECTED');
      this._actions = Array.isArray(response.actions)
        ? response.actions.map((item) => ({
            action_name: String(item.action_name || ''), category: String(item.category || ''), holdable: Boolean(item.holdable),
          })).filter((item) => item.action_name)
        : [];
      this._actionListState = 'ready';
      this._actionError = null;
      this._touch();
    } catch (error) {
      this._actionListState = 'error';
      this._actionError = grpcCode(error).toLowerCase();
      this._touch();
      throw codedError(this._actionError.toUpperCase());
    }
  }

  async triggerAction(actionName, holdMs) {
    const name = typeof actionName === 'string' ? actionName : '';
    if (!name || !this._client || !['waiting', 'live'].includes(this._status) || this._actionListState !== 'ready') {
      throw codedError('NOT_CONNECTED');
    }
    const action = (this._actions || []).find((item) => item.action_name === name);
    if (!action) throw codedError('ACTION_NOT_ALLOWED');
    const hasHold = holdMs !== undefined && holdMs !== null && holdMs !== 0;
    if (hasHold && (!Number.isInteger(holdMs) || holdMs < 250 || holdMs > 10_000)) throw codedError('INVALID_HOLD_MS');
    if (hasHold && !action.holdable) throw codedError('HOLD_NOT_ALLOWED');
    const inflightKey = name;
    if (this._inflight.has(inflightKey)) throw codedError('RATE_LIMITED');
    this._inflight.add(inflightKey);
    const started = this._now();
    const request = { action_name: name };
    if (hasHold) request.hold_ms = holdMs;
    let response;
    try {
      response = await this._unary('triggerGameAction', request, 3000 + (hasHold ? holdMs : 0));
    } catch (error) {
      const code = grpcCode(error);
      const entry = {
        id: this._nextLogId++, at: this._now(), actionName: name, holdMs: hasHold ? holdMs : null, ok: false,
        status: code.toLowerCase(), message: this._safeDetail(error) || '', durationMs: this._now() - started,
      };
      this._triggerLog.unshift(entry);
      if (this._triggerLog.length > 50) this._triggerLog.length = 50;
      if (code === 'UNAUTHENTICATED') {
        this._status = 'unauthenticated';
        this._statusDetail = this._safeDetail(error);
        this._actions = null;
        this._actionListState = 'error';
        this._actionError = 'unauthenticated';
        this._frameTimes = [];
        this._telemetryHz = 0;
        this._freshness.reset();
      }
      this._touch();
      throw codedError(code);
    } finally {
      this._inflight.delete(inflightKey);
    }
    const status = triggerStatusName(response.status);
    const now = this._now();
    const message = typeof response.message === 'string' ? response.message.slice(0, 500) : '';
    const result = {
      ok: true, status, message, actionName: name, holdMs: hasHold ? holdMs : null,
      durationMs: now - started, at: now,
    };
    this._triggerLog.unshift({
      id: this._nextLogId++, at: now, actionName: name, holdMs: hasHold ? holdMs : null, ok: status === 'ok',
      status, message, durationMs: now - started,
    });
    if (this._triggerLog.length > 50) this._triggerLog.length = 50;
    this._touch();
    return result;
  }
}
