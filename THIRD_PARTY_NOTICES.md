# Third-party notices

Web of Star Controller is an unofficial, independent community project. The MIT license in the root `LICENSE` applies to this project's original code. The following components remain under their own licenses.

- **Star Citizen SDK 5.0.4** in `starcitizen-sdk-sc-5.0.4/`: source-available under the Star Citizen Developer Terms and Licence. Its `LICENSE`, `NOTICE`, `TRADEMARKS.md` and other notices are kept in that directory. Only the protocol schemas and supporting sources needed to build/test this project are published; the SDK's prebuilt Telemetry Viewer binary is excluded. Star Citizen SDK is used for a free, non-commercial Star Citizen community project and this repository is not endorsed by Cloud Imperium Games.
- **Game action icons** in `public/game-icons/`: official game UI SVG artwork owned by Cloud Imperium Games, distributed as part of this Star Citizen interoperability tool under the separate terms preserved in `public/game-icons/LICENSE.md`. See `public/game-icons/README.md` for provenance and inherited aliases.
- **Microsoft Edge WebView2 SDK** assemblies and loader in `windows/lib/`, plus runtime DLLs beside the Windows executable: Microsoft licensing terms are preserved in `windows/lib/WEBVIEW2-LICENSE.txt` and `windows/lib/WEBVIEW2-NOTICE.txt`.
- **@grpc/grpc-js**, **@grpc/proto-loader**, protobufjs and their transitive dependencies: installed from npm under the licenses recorded in `package-lock.json` and each package's own license files.
- **Fonts** included under `public/fonts/` retain their SIL Open Font License texts in that directory.

The repository does not contain the game client, game captures, game executables, player telemetry, runtime access files, logs, or account credentials.
