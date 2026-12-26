"""
wahidgold9 3D V2.0 — Local HTTPS PWA & AR Camera Server
Auto-generates a self-signed SAN X.509 certificate for localhost + LAN IPv4
using Python `cryptography` (already installed) and serves `dist/` over HTTPS:8443
so Safari (iOS/iPadOS) & Chrome (Android) allow PWA install, Service Worker, and AR Camera!
"""

import datetime
import ipaddress
import os
import socket
import ssl
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST_DIR = os.path.join(ROOT_DIR, "dist")
CERT_DIR = os.path.join(ROOT_DIR, "certs")
CERT_PATH = os.path.join(CERT_DIR, "wahidgold9.crt")
KEY_PATH = os.path.join(CERT_DIR, "wahidgold9.key")


def get_lan_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def ensure_cert(lan_ip: str):
    os.makedirs(CERT_DIR, exist_ok=True)
    if os.path.exists(CERT_PATH) and os.path.exists(KEY_PATH):
        return

    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.x509.oid import NameOID

    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    subject = issuer = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "wahidgold9-3d.local")])

    sans = [
        x509.DNSName("localhost"),
        x509.DNSName("wahidgold9-3d.local"),
        x509.IPAddress(ipaddress.IPv4Address("127.0.0.1")),
    ]
    try:
        if lan_ip != "127.0.0.1":
            sans.append(x509.IPAddress(ipaddress.IPv4Address(lan_ip)))
    except Exception:
        pass

    now = datetime.datetime.now(datetime.timezone.utc)
    cert = (
        x509.CertificateBuilder()
        .subject_name(subject)
        .issuer_name(issuer)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - datetime.timedelta(days=1))
        .not_valid_after(now + datetime.timedelta(days=825))
        .add_extension(x509.SubjectAlternativeName(sans), critical=False)
        .sign(key, hashes.SHA256())
    )

    with open(KEY_PATH, "wb") as f:
        f.write(
            key.private_bytes(
                encoding=serialization.Encoding.PEM,
                format=serialization.PrivateFormat.TraditionalOpenSSL,
                encryption_algorithm=serialization.NoEncryption(),
            )
        )
    with open(CERT_PATH, "wb") as f:
        f.write(cert.public_bytes(serialization.Encoding.PEM))
    print(f"[HTTPS] Generated self-signed SAN cert for localhost & {lan_ip}")


def main():
    port = int(os.environ.get("WAHIDGOLD_HTTPS_PORT", "8443"))
    lan_ip = get_lan_ip()
    ensure_cert(lan_ip)

    handler = partial(WahidGoldHandler, directory=DIST_DIR)
    server = ThreadingHTTPServer(("0.0.0.0", port), handler)
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(certfile=CERT_PATH, keyfile=KEY_PATH)
    server.socket = ctx.wrap_socket(server.socket, server_side=True)

    print("=" * 68)
    print("  wahidgold9 3D v6.2 PRO — Local HTTPS Server (PWA + AR + Audio)")
    print("=" * 68)
    print(f"  PC Browser:        https://localhost:{port}")
    print(f"  iPhone / iPad:     https://{lan_ip}:{port}")
    print(f"  Minelab Bridge:    https://{lan_ip}:{port}/?demo=minelab")
    print(f"  Updates Hub:       https://{lan_ip}:{port}/?demo=updates")
    print("  (Accept the local certificate warning once on mobile/Safari)")
    print("  Safari: Share -> Add to Home Screen for offline PWA + GPX Audio")
    print("=" * 68)
    server.serve_forever()


class WahidGoldHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        if self.path.startswith("/updates/") or self.path.startswith("/sw.js"):
            self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        super().end_headers()


if __name__ == "__main__":
    main()
