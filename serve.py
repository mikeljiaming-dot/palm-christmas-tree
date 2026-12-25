#!/usr/bin/env python3
"""
Local HTTPS + optional HTTP static server for Palm-Anchored WebAR Christmas Tree.

- Automatically generates a SAN self-signed TLS certificate covering localhost,
  127.0.0.1, and current LAN IPv4 addresses via OpenSSL (re-generated when IP changes).
- Explicit MIME types for .mjs, .wasm, .task so Safari / Chrome load modules & WASM cleanly.
- Prints a scannable terminal QR code for quick iPhone / Android LAN testing.
"""

from __future__ import annotations

import argparse
import http.server
import ipaddress
import os
import shutil
import socket
import ssl
import subprocess
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent
WEB_DIR = ROOT / "web"
CERT_DIR = ROOT / "certs"
CERT_FILE = CERT_DIR / "local-cert.pem"
KEY_FILE = CERT_DIR / "local-key.pem"
IP_STAMP = CERT_DIR / "san-ips.txt"


def detect_lan_ips() -> list[str]:
    ips: set[str] = set()
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("192.0.2.1", 80))
        ip = s.getsockname()[0]
        s.close()
        if not ip.startswith("127.") and not ip.startswith("198.18."):
            ips.add(ip)
    except OSError:
        pass

    try:
        out = subprocess.check_output(["ifconfig"], text=True, stderr=subprocess.DEVNULL)
        for line in out.splitlines():
            line = line.strip()
            if line.startswith("inet "):
                parts = line.split()
                if len(parts) >= 2:
                    cand = parts[1]
                    try:
                        addr = ipaddress.IPv4Address(cand)
                        if addr.is_private and not addr.is_loopback and not addr.is_link_local:
                            ips.add(cand)
                    except ValueError:
                        pass
    except Exception:
        pass

    return sorted(ips)


def ensure_tls_cert(lan_ips: list[str]) -> tuple[Path, Path]:
    CERT_DIR.mkdir(parents=True, exist_ok=True)
    stamp = ",".join(lan_ips)
    if CERT_FILE.exists() and KEY_FILE.exists() and IP_STAMP.exists():
        if IP_STAMP.read_text(encoding="utf-8").strip() == stamp:
            return CERT_FILE, KEY_FILE

    openssl = shutil.which("openssl") or "/usr/bin/openssl"
    san_entries = ["DNS:localhost", "IP:127.0.0.1"] + [f"IP:{ip}" for ip in lan_ips]
    cnf = CERT_DIR / "openssl-san.cnf"
    cnf.write_text(
        "\n".join(
            [
                "[req]",
                "distinguished_name = req_distinguished_name",
                "x509_extensions = v3_req",
                "prompt = no",
                "",
                "[req_distinguished_name]",
                "CN = Palm Christmas Tree Local HTTPS",
                "",
                "[v3_req]",
                "keyUsage = digitalSignature, keyEncipherment",
                "extendedKeyUsage = serverAuth",
                f"subjectAltName = {','.join(san_entries)}",
                "",
            ]
        ),
        encoding="utf-8",
    )
    subprocess.check_call(
        [
            openssl,
            "req",
            "-x509",
            "-newkey",
            "rsa:2048",
            "-nodes",
            "-keyout",
            str(KEY_FILE),
            "-out",
            str(CERT_FILE),
            "-days",
            "365",
            "-config",
            str(cnf),
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    IP_STAMP.write_text(stamp + "\n", encoding="utf-8")
    return CERT_FILE, KEY_FILE


# ----------------- Minimal pure-Python QR Code (Byte mode, ECC-L, Version 1..4) -----------------
_QR_VER_TABLE = {
    1: (21, 19, 7, []),
    2: (25, 34, 10, [6, 18]),
    3: (29, 55, 15, [6, 22]),
    4: (33, 80, 20, [6, 26]),
}


def _gf_mul(a: int, b: int) -> int:
    r = 0
    while b:
        if b & 1:
            r ^= a
        a <<= 1
        if a & 0x100:
            a ^= 0x11D
        b >>= 1
    return r


def _rs_gen(nsym: int) -> list[int]:
    g = [1]
    exp = 1
    for _ in range(nsym):
        ng = [0] * (len(g) + 1)
        for i, c in enumerate(g):
            ng[i] ^= c
            ng[i + 1] ^= _gf_mul(c, exp)
        g = ng
        exp = _gf_mul(exp, 2)
    return g


def _rs_encode(data: list[int], nsym: int) -> list[int]:
    gen = _rs_gen(nsym)
    res = list(data) + [0] * nsym
    for i in range(len(data)):
        coef = res[i]
        if coef != 0:
            for j in range(1, len(gen)):
                res[i + j] ^= _gf_mul(gen[j], coef)
    return res[len(data) :]


def _qr_bch(val: int, poly: int, bits: int) -> int:
    d = val << bits
    while d.bit_length() >= poly.bit_length():
        d ^= poly << (d.bit_length() - poly.bit_length())
    return d


def render_ascii_qr(text: str) -> str | None:
    payload = text.encode("utf-8")
    ver = None
    for v, (_, data_cap, _, _) in _QR_VER_TABLE.items():
        if len(payload) <= data_cap - 2:
            ver = v
            break
    if ver is None:
        return None

    size, data_cap, ec_len, aligns = _QR_VER_TABLE[ver]

    # Bit stream (Byte mode 0100, count 8 bits, payload, terminator, pad bytes)
    bits: list[int] = [0, 1, 0, 0]
    for i in range(7, -1, -1):
        bits.append((len(payload) >> i) & 1)
    for b in payload:
        for i in range(7, -1, -1):
            bits.append((b >> i) & 1)
    total_bits = data_cap * 8
    bits.extend([0] * min(4, total_bits - len(bits)))
    while len(bits) % 8 != 0:
        bits.append(0)
    codewords = [int("".join(map(str, bits[i : i + 8])), 2) for i in range(0, len(bits), 8)]
    pads = [0xEC, 0x11]
    p_idx = 0
    while len(codewords) < data_cap:
        codewords.append(pads[p_idx % 2])
        p_idx += 1
    full_cw = codewords + _rs_encode(codewords, ec_len)
    data_bits = []
    for cw in full_cw:
        for i in range(7, -1, -1):
            data_bits.append((cw >> i) & 1)

    grid: list[list[int | None]] = [[None] * size for _ in range(size)]
    func: list[list[bool]] = [[False] * size for _ in range(size)]

    def set_m(r: int, c: int, val: int, is_func: bool = True) -> None:
        if 0 <= r < size and 0 <= c < size:
            grid[r][c] = val
            func[r][c] = is_func

    def draw_finder(r0: int, c0: int) -> None:
        for dr in range(-1, 8):
            for dc in range(-1, 8):
                r, c = r0 + dr, c0 + dc
                if 0 <= r < size and 0 <= c < size:
                    in_outer = 0 <= dr <= 6 and 0 <= dc <= 6
                    dark = in_outer and (
                        dr in (0, 6) or dc in (0, 6) or (2 <= dr <= 4 and 2 <= dc <= 4)
                    )
                    set_m(r, c, 1 if dark else 0, True)

    draw_finder(0, 0)
    draw_finder(0, size - 7)
    draw_finder(size - 7, 0)

    for i in range(8, size - 8):
        set_m(6, i, 1 if i % 2 == 0 else 0, True)
        set_m(i, 6, 1 if i % 2 == 0 else 0, True)

    if aligns:
        for ar in aligns:
            for ac in aligns:
                if (ar == 6 and ac == 6) or (ar == 6 and ac == size - 7) or (ar == size - 7 and ac == 6):
                    continue
                for dr in range(-2, 3):
                    for dc in range(-2, 3):
                        dark = max(abs(dr), abs(dc)) in (0, 2)
                        set_m(ar + dr, ac + dc, 1 if dark else 0, True)

    set_m(4 * ver + 9, 8, 1, True)  # dark module
    for i in range(9):
        if not func[8][i]:
            set_m(8, i, 0, True)
        if not func[i][8]:
            set_m(i, 8, 0, True)
    for i in range(8):
        if not func[8][size - 1 - i]:
            set_m(8, size - 1 - i, 0, True)
        if not func[size - 1 - i][8]:
            set_m(size - 1 - i, 8, 0, True)

    # Zigzag data placement with mask 0 ((r + c) % 2 == 0)
    bit_i = 0
    up = True
    c = size - 1
    while c > 0:
        if c == 6:
            c -= 1
        rows = range(size - 1, -1, -1) if up else range(size)
        for r in rows:
            for dc in (0, -1):
                cc = c + dc
                if not func[r][cc]:
                    b = data_bits[bit_i] if bit_i < len(data_bits) else 0
                    bit_i += 1
                    if (r + cc) % 2 == 0:
                        b ^= 1
                    grid[r][cc] = b
        up = not up
        c -= 2

    # Format info: ECC L (01), mask 0 (000) -> 01000
    fmt_data = 0b01000
    fmt = ((fmt_data << 10) | _qr_bch(fmt_data, 0b10100110111, 10)) ^ 0b101010000010010
    fb = [(fmt >> i) & 1 for i in range(15)]
    tl_coords = [
        (8, 0), (8, 1), (8, 2), (8, 3), (8, 4), (8, 5), (8, 7), (8, 8),
        (7, 8), (5, 8), (4, 8), (3, 8), (2, 8), (1, 8), (0, 8),
    ]
    for i, (r, cc) in enumerate(tl_coords):
        grid[r][cc] = fb[14 - i]
    for i in range(7):
        grid[size - 1 - i][8] = fb[i]
    for i in range(8):
        grid[8][size - 8 + i] = fb[7 + i]

    # Render with Unicode half-blocks & 2-module quiet zone
    quiet = 2
    padded = [[0] * (size + quiet * 2) for _ in range(size + quiet * 2)]
    for r in range(size):
        for cc in range(size):
            padded[r + quiet][cc + quiet] = 1 if grid[r][cc] else 0

    lines: list[str] = []
    for r in range(0, len(padded), 2):
        row_chars = []
        for cc in range(len(padded[0])):
            top = padded[r][cc]
            bot = padded[r + 1][cc] if r + 1 < len(padded) else 0
            # Dark modules rendered as spaces inside inverted/light display so phone scanners read reliably
            if not top and not bot:
                row_chars.append("█")
            elif not top and bot:
                row_chars.append("▀")
            elif top and not bot:
                row_chars.append("▄")
            else:
                row_chars.append(" ")
        lines.append("".join(row_chars))
    return "\n".join(lines)


class ARHTTPRequestHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".mjs": "text/javascript; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".svg": "image/svg+xml",
        ".wasm": "application/wasm",
        ".task": "application/octet-stream",
        ".json": "application/json; charset=utf-8",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB_DIR), **kwargs)

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store" if self.path.endswith((".html", ".js", ".css")) else "public, max-age=86400")
        super().end_headers()

    def log_message(self, format: str, *args) -> None:
        # Keep terminal output neat and focused
        if os.environ.get("AR_VERBOSE_LOG") == "1":
            super().log_message(format, *args)


class ThreadingServer(http.server.ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 64


def main() -> int:
    parser = argparse.ArgumentParser(description="Serve palm-christmas-tree WebAR app")
    parser.add_argument("--https-port", type=int, default=8443)
    parser.add_argument("--http-port", type=int, default=0, help="Optional localhost HTTP port (e.g. 8765)")
    parser.add_argument("--no-https", action="store_true")
    parser.add_argument("--host", default="0.0.0.0")
    args = parser.parse_args()

    if not WEB_DIR.is_dir():
        print(f"[ERROR] web directory not found: {WEB_DIR}", file=sys.stderr)
        return 1

    lan_ips = detect_lan_ips()
    servers: list[ThreadingServer] = []
    threads: list[threading.Thread] = []

    if not args.no_https:
        cert_file, key_file = ensure_tls_cert(lan_ips)
        https_srv = ThreadingServer((args.host, args.https_port), ARHTTPRequestHandler)
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(certfile=str(cert_file), keyfile=str(key_file))
        https_srv.socket = ctx.wrap_socket(https_srv.socket, server_side=True)
        servers.append(https_srv)
        t = threading.Thread(target=https_srv.serve_forever, daemon=True)
        t.start()
        threads.append(t)

        print("\n=== 掌心圣诞树 WebAR · 本地 HTTPS 服务已启动 ===")
        print(f"本机打开: https://localhost:{args.https_port}")
        if lan_ips:
            primary_url = f"https://{lan_ips[0]}:{args.https_port}"
            for ip in lan_ips:
                print(f"手机局域网: https://{ip}:{args.https_port}")
            qr = render_ascii_qr(primary_url)
            if qr:
                print("\n手机扫码打开（与电脑连同一 Wi-Fi）：")
                print(qr)
        print("\n首次使用自签名证书提示：")
        print("  - iPhone Safari：点「显示详细信息」→「访问此网站」→ 允许摄像头与麦克风")
        print("  - Android Chrome：点「高级」→「继续前往」→ 允许摄像头与麦克风")
        print(f"  - 演示模式直达：https://localhost:{args.https_port}/?demo=1\n")

    if args.http_port:
        http_host = "127.0.0.1"
        http_srv = ThreadingServer((http_host, args.http_port), ARHTTPRequestHandler)
        servers.append(http_srv)
        t = threading.Thread(target=http_srv.serve_forever, daemon=True)
        t.start()
        threads.append(t)
        print(f"本机 HTTP 调试: http://127.0.0.1:{args.http_port}  (演示: http://127.0.0.1:{args.http_port}/?demo=1)")

    if not servers:
        print("[ERROR] Nothing to serve (both HTTPS disabled and --http-port unset)", file=sys.stderr)
        return 1

    print("按 Ctrl+C 停止服务。\n", flush=True)
    try:
        threading.Event().wait()
    except KeyboardInterrupt:
        print("\n正在停止服务…")
        for s in servers:
            s.shutdown()
            s.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
