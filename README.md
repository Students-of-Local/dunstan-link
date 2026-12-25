# Dunstan Link · dsl

Headless device control and offline G-code analysis for agents and terminal users. Blood compiles to the included WebAssembly module. It selects protocol commands, decides which actions require confirmation, and computes the motion model. A Node.js host supplies arguments, files, transports, IPP framing and JSON output. No desktop, local service, browser, account or Blood installation is required to run it.

## Install

Use Node.js 22.18 or newer with npm and Git. Node 24 is recommended.

    npm install -g github:Students-of-Local/dunstan-link
    dsl --help
    dsl plan grbl status --json

Alternatively, clone this repository, run npm ci, then use node dsl.mjs in place of dsl. For network and simulation use, the checkout can run directly without npm dependencies. Serial access uses the optional serialport package and the host OS driver. Windows COM ports and Unix /dev paths are supported. Some mobile and embedded systems lack a compatible runtime or driver.

## Connect

Use your own addresses. Adding a profile saves settings locally without opening the device. The first profile becomes active. Select another with dsl use NAME or specify --device NAME explicitly.

    dsl add bench moonraker http://printer.local:7125
    dsl --device bench status --json
    dsl files --json
    dsl watch 5 --json
    dsl upload part.gcode --dry-run
    dsl start part.gcode --dry-run
    dsl ports
    dsl add mill grbl /dev/ttyUSB0 115200
    dsl add laser grbl tcp://controller.local:23
    dsl add office ipp ipp://printer.local:631/ipp/print
    dsl --device office status
    dsl --device office print page.pdf --dry-run
    dsl --profile marlin --address COM7 --baud 115200 status
    dsl plan websocket send hello

Use --yes to execute a reviewed machine write. Never blindly retry an action after a timeout. A submitted command does not confirm completion. Serial port opens can reset a controller. Verify workholding, clearances, safety interlocks and materials at the machine. This CLI offers no physical emergency stop or automatic collision prevention.

| Profile | Transport and scope |
| --- | --- |
| moonraker | HTTP(S) Klipper state, jobs, queue, files, upload, download, deletion, history, macros and G-code. Creality-specific native WebSocket status, CFS and LED commands depend on firmware. |
| octoprint | HTTP(S) state, job, files, upload, pause, resume, cancel, home and commands |
| marlin | Serial or TCP text, M105 and SD job controls |
| grbl | Serial or TCP text, real-time status, feed hold and resume for compatible CNC and laser controllers |
| raw | Serial or TCP, LF-terminated text. Bluetooth devices must expose a serial port. |
| websocket | ws:// or wss:// text frames |
| ipp | ipp:// or ipps:// status, jobs, print and cancel JOB_ID. Requires a compatible printer accepting your MIME type and unauthenticated requests. |
| jetdirect | tcp://printer.local:9100 print FILE sends printer-ready bytes unchanged. No file conversion. |

For IPP, check document-format-supported before printing. PDF, JPEG, plain text and PWG raster are inferred by extension. Override with --format. For text transports, listen SECONDS receives data and shell --yes writes each input line until .exit. These are diagnostic tools, not acknowledgement-aware CNC program streamers. --timeout sets the receive window in seconds after a single stream write. Serial defaults to 115200 baud. Use only trusted endpoints. DSL_API_KEY supplies X-Api-Key to HTTP profiles. Settings live under ~/.config/dunstan-link or DSL_HOME. Avoid credentials in addresses. dsl remove NAME --yes removes only a local profile.

## Agents

Use --json for one compact JSON value per response or one per event when streaming. Failures return a nonzero exit with an error on stderr. Pin the target with --device or with both --profile and --address. Plan and dry-run require no machine connection. Plan describes a protocol operation. Dry-run resolves the actual device and relative file path. dsl wait polls Moonraker until the job is neither printing nor paused. Inspect print_stats.state before treating the job as complete.

    dsl plan moonraker start part.gcode --json
    dsl --device bench start part.gcode --dry-run --json
    dsl --device bench wait 5 --json

## Offline simulation and speed analysis

    dsl simulate part.gcode --width 250 --depth 250 --height 250 --json
    dsl optimize part.gcode --speed 200 --accel 3000 --flow 12 --factor 1.25 --json

All these settings are illustrative defaults. Supply measured machine limits. Speed is mm/s, acceleration mm/s², volumetric flow mm³/s, build envelope mm from zero, filament diameter 1.75 mm and density 1.24 g/cm³. The estimate uses a single material. Input is uncompressed text G-code up to 64 MiB.

The Blood engine integrates G0/G1 and XY-plane G2/G3 I/J moves, helical Z travel, G20/G21, G90/G91, M82/M83, G92, retraction recovery and simple Klipper SET_VELOCITY_LIMIT ACCEL settings. The initial position is zero. XYZ and extrusion modes are independent. Unsupported arcs use a chord. The bounds check examines endpoints only. Ignored commands, malformed lines and unsupported arcs are counted. Heating, dwell, purge macros, offsets, homing, extrusion-only timing, firmware lookahead, jerk and machine geometry are not simulated.

motion_floor_s assumes continuous travel at each capped segment speed. stop_each_move_s uses triangular or trapezoidal ramps with zero speed at junctions. These are motion scenarios, not guaranteed bounds on a whole print. optimize evaluates nine feed factors under the same limits, then reports the lowest tested factor within 2% of the fastest modeled time. This is an offline comparison, never a machine setting recommendation. It neither rewrites G-code nor transmits it.

## Verify or rebuild

    npm ci
    npm test
    npm run build

The test suite runs offline against in-memory fixtures, temporary profiles and loopback HTTP, IPP and TCP devices. It includes 250 independently computed motion cases. Rebuilding requires Blood 0.0.23, Clang with wasm32 support and wasm-ld. Set BLOOD_CC and BLOOD_WASM_LD to those executables as needed. The shipped module was built using WASI SDK 35. npm run build runs Blood checks and VM tests before compiling. Run npm test again after rebuilding.

Hardware verification covers read-only Creality K2 queries and file transfer. Other controllers require local validation before use. No cloud printing, proprietary USB protocols or general-purpose slicing are included.
