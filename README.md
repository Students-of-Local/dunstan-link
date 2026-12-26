# Dunstan Link · dsl

A headless CLI for machine control and offline G-code analysis. All application code is Blood. Each download contains one native executable that uses operating system APIs directly. No Node.js, daemon, cloud login, compiler or graphical session is required.

## Install v0.2.0

Windows PowerShell on x64 or ARM64

    irm https://raw.githubusercontent.com/Students-of-Local/dunstan-link/v0.2.0/install.ps1 | iex

Linux (glibc) or macOS 15+ on x64 or ARM64

    curl -fsSL https://raw.githubusercontent.com/Students-of-Local/dunstan-link/v0.2.0/install.sh | sh

The installer selects the CPU, checks the archive against the release SHA256SUMS and runs the executable before installation. Default location is ~/.local/bin. Set DSL_BIN_DIR to choose another folder. If that directory is outside your shell PATH, add it or use the full path. For manual installation, inspect [the release files](https://github.com/Students-of-Local/dunstan-link/releases/tag/v0.2.0).

    dsl --version
    dsl --help
    dsl plan grbl status --json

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

For IPP, check document-format-supported before printing. PDF, JPEG, plain text and PWG raster are inferred by extension. Override with --format. For text transports, listen SECONDS receives data and shell --yes writes each input line until .exit. These diagnostic tools lack acknowledgement-aware CNC program streaming. --timeout sets the receive window in seconds after a single stream write. Serial defaults to 115200 baud. Use only trusted endpoints. DSL_API_KEY supplies X-Api-Key to HTTP profiles. Settings live under ~/.config/dunstan-link or DSL_HOME. Avoid credentials in addresses. dsl remove NAME --yes removes only a local profile.

## Agents

Use --json for one compact JSON value per response or one per event when streaming. Failures return a nonzero exit with an error on stderr. Pin the target with --device or with both --profile and --address. Plan and dry-run require no machine connection. Plan describes a protocol operation. Dry-run resolves the actual device and relative file path. dsl wait polls Moonraker until the job is neither printing nor paused. Inspect print_stats.state before treating the job as complete.

    dsl plan moonraker start part.gcode --json
    dsl --device bench start part.gcode --dry-run --json
    dsl --device bench wait 5 --json

## Offline simulation and speed analysis

    dsl simulate part.gcode --width 250 --depth 250 --height 250 --json
    dsl optimize part.gcode --speed 200 --accel 3000 --flow 12 --factor 1.25 --json

All these settings are illustrative defaults. Supply measured machine limits. Speed is mm/s, acceleration mm/s², volumetric flow mm³/s, build envelope mm from zero, filament diameter 1.75 mm and density 1.24 g/cm³. The estimate uses a single material. Input is uncompressed text G-code up to 256 MiB.

The Blood engine integrates G0/G1 and XY-plane G2/G3 I/J moves, helical Z travel, G20/G21, G90/G91, M82/M83, G92, retraction recovery and simple Klipper SET_VELOCITY_LIMIT ACCEL settings. The initial position is zero. XYZ and extrusion modes are independent. Unsupported arcs use a chord. The bounds check examines endpoints only. Ignored commands, malformed lines and unsupported arcs are counted. Heating, dwell, purge macros, offsets, homing, extrusion-only timing, firmware lookahead, jerk and machine geometry are not simulated.

motion_floor_s assumes continuous travel at each capped segment speed. stop_each_move_s uses triangular or trapezoidal ramps with zero speed at junctions. Actual print duration can fall outside both estimates. optimize evaluates nine feed factors under the same limits, then reports the lowest tested factor within 2% of the fastest modeled time. This is an offline comparison, never a machine setting recommendation. It neither rewrites G-code nor transmits it.

## Verify or rebuild

Use [Blood v0.0.23](https://github.com/anomalyco/blood/releases/tag/v0.0.23) and Clang. From the repository root run

    blood pkg fetch
    blood check
    blood test --engine vm

On Linux or Apple Silicon use `blood build --release -o dsl`. On Windows put LLVM-MinGW on PATH and run `.\build.ps1 -Arch x64` or `.\build.ps1 -Arch arm64`. The [build workflow](.github/workflows/test.yml) contains the exact compiler checksums, Intel Mac linking steps and native smoke tests. The Blood tests include 250 analytical motion cases.

## Compatibility

The Creality K2 was tested over LAN with status, CFS queries, G-code transfer and print start. On an HTTP Moonraker profile, `dsl native` reads Creality WebSocket telemetry on port 9999. Other firmware, serial drivers, paper formats and authentication policies vary. Validate the profile on your machine before sending jobs. Cloud printing, proprietary USB protocols and general-purpose slicing are outside this release.

Keep plaintext transports on trusted networks. Encrypted connections use the experimental [Blood TLS package](https://github.com/anomalyco/blood/tree/v0.0.23/pkg/tls) and require TLS 1.3 compatibility. See [third-party notices](notices/THIRD-PARTY-NOTICES.md).
