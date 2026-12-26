"""
wahidgold9 3D — Optional Python Scientific DSP Companion Server (FastAPI + NumPy)
Runs on http://localhost:8091 with full CORS support for browser / LAN tablets.
"""

from typing import List, Optional
import math
import numpy as np
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

app = FastAPI(title="wahidgold9 3D DSP Companion API", version="5.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class GridPayload(BaseModel):
    nx: int
    ny: int
    values: List[float]
    n_sigma: float = 2.8


class MetalPayload(BaseModel):
    channels6: List[float]
    fe_ratio: float = 0.15


class ERTPoint(BaseModel):
    x: float
    a: float
    rho: float


class ERTPayload(BaseModel):
    points: List[ERTPoint]
    nx: int = 32
    nz: int = 16
    size_x: float = 12.0
    max_depth: float = 6.0


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "wahidgold9-3d-python-dsp",
        "version": "5.0.0",
        "numpy": np.__version__,
    }


@app.post("/api/dsp/despike")
def hampel_despike(payload: GridPayload):
    arr = np.array(payload.values, dtype=np.float64).reshape((payload.ny, payload.nx))
    out = arr.copy()
    for y in range(payload.ny):
        y0, y1 = max(0, y - 1), min(payload.ny, y + 2)
        for x in range(payload.nx):
            x0, x1 = max(0, x - 1), min(payload.nx, x + 2)
            patch = arr[y0:y1, x0:x1].ravel()
            med = float(np.median(patch))
            mad = float(np.median(np.abs(patch - med))) * 1.4826
            thresh = payload.n_sigma * max(mad, 1e-4)
            if abs(arr[y, x] - med) > thresh:
                out[y, x] = med
    return {"nx": payload.nx, "ny": payload.ny, "values": out.ravel().tolist()}


@app.post("/api/metal/analyze")
def analyze_metal(payload: MetalPayload):
    times = np.array([15.0, 35.0, 70.0, 140.0, 260.0, 450.0], dtype=np.float64)
    ch = np.maximum(1e-5, np.array(payload.channels6[:6], dtype=np.float64))
    slope, _ = np.polyfit(times[2:], np.log(ch[2:]), 1)
    tau_slow = float(np.clip(-1.0 / slope if slope < -1e-4 else 450.0, 8.0, 480.0))
    retention = float(np.clip(ch[4] / ch[0], 0.0, 1.0))
    cond_idx = int(round(np.clip((math.log10(tau_slow) / math.log10(380.0)) * 68.0 + retention * 36.0, 4.0, 100.0)))
    ferrous_idx = int(round(np.clip(payload.fe_ratio * 82.0 + (18.0 if tau_slow < 45 else 0.0), 0.0, 100.0)))
    return {
        "tau_slow_us": round(tau_slow, 1),
        "conductivity_index": cond_idx,
        "ferrous_index": ferrous_idx,
        "note": "Physics-based decay analysis; non-ferrous metals overlap probabilistically.",
    }


@app.post("/api/ert/invert")
def ert_invert(payload: ERTPayload):
    if not payload.points:
        return {"nx": payload.nx, "nz": payload.nz, "resistivity_ohm_m": [120.0] * (payload.nx * payload.nz)}
    bg = float(np.mean([math.log10(max(1.0, p.rho)) for p in payload.points]))
    model = np.full((payload.nz, payload.nx), bg, dtype=np.float64)
    dx = payload.size_x / max(1, payload.nx - 1)
    dz = payload.max_depth / max(1, payload.nz - 1)

    for _ in range(5):
        upd = np.zeros_like(model)
        wt = np.zeros_like(model)
        for p in payload.points:
            obs = math.log10(max(1.0, p.rho))
            depth = p.a * 0.519
            sx = max(dx * 1.1, p.a * 0.55)
            sz = max(dz * 1.0, depth * 0.42)
            xs = np.arange(payload.nx) * dx
            zs = np.arange(payload.nz) * dz
            G = np.exp(-0.5 * (((xs[None, :] - p.x) / sx) ** 2 + ((zs[:, None] - depth) / sz) ** 2))
            denom = float(np.sum(G))
            pred = float(np.sum(G * model) / denom) if denom > 0 else bg
            res = obs - pred
            upd += G * res * 0.65
            wt += G
        model += upd / (wt + 0.25)

    return {
        "nx": payload.nx,
        "nz": payload.nz,
        "resistivity_ohm_m": np.power(10.0, np.clip(model, 0.1, 4.7)).ravel().round(1).tolist(),
    }


class RawTextPayload(BaseModel):
    text: str


@app.get("/api/hardware/ports")
def list_serial_ports():
    try:
        import serial.tools.list_ports  # type: ignore
        ports = [
            {"device": p.device, "description": p.description}
            for p in serial.tools.list_ports.comports()
        ]
        return {"pyserial": True, "ports": ports}
    except Exception:
        return {
            "pyserial": False,
            "ports": [],
            "note": "Optional: pip install pyserial for desktop USB port enumeration (browser WebSerial works without it).",
        }


@app.post("/api/parsers/res2dinv")
def parse_res2dinv(payload: RawTextPayload):
    lines = [l.strip() for l in payload.text.splitlines() if l.strip()]
    if len(lines) < 7:
        return {"error": "Invalid Res2DInv file"}
    arr_code = int(float(lines[2])) if lines[2].replace(".", "").isdigit() else 1
    readings = []
    for line in lines[6:]:
        parts = line.replace(",", " ").split()
        try:
            nums = [float(x) for x in parts]
        except ValueError:
            continue
        if len(nums) >= 3 and not (nums[0] == 0 and nums[1] == 0 and nums[2] == 0):
            readings.append({"x": nums[0], "a": nums[1], "rho": nums[2], "ip": nums[3] if len(nums) > 3 else 0.0})
    return {"array_code": arr_code, "count": len(readings), "readings": readings}


@app.post("/api/parsers/surfer-grd")
def parse_surfer_grd(payload: RawTextPayload):
    toks = payload.text.split()
    if len(toks) < 12 or toks[0].upper() != "DSAA":
        return {"error": "Not a Surfer DSAA ASCII grid"}
    nx, ny = int(toks[1]), int(toks[2])
    vals = [float(x) for x in toks[9 : 9 + nx * ny]]
    return {"nx": nx, "ny": ny, "xmin": float(toks[3]), "xmax": float(toks[4]), "ymin": float(toks[5]), "ymax": float(toks[6]), "values": vals}


class BScanPayload(BaseModel):
    traces_x: int
    samples_z: int
    size_x: float
    dt_ns: float
    values: List[float]


@app.post("/api/gpr/velocity-fit")
def gpr_velocity_fit(payload: BScanPayload):
    arr = np.array(payload.values, dtype=np.float64).reshape((payload.samples_z, payload.traces_x))
    dx = payload.size_x / max(1, payload.traces_x - 1)
    best_score, best_v = -1.0, 0.1
    for v in np.arange(0.06, 0.165, 0.01):
        for x0 in range(2, payload.traces_x - 2, 3):
            for z0 in range(4, payload.samples_z - 4, 4):
                t0 = z0 * payload.dt_ns
                vals = []
                for k in range(-8, 9):
                    ix = x0 + k
                    if 0 <= ix < payload.traces_x:
                        t = math.sqrt(t0 * t0 + (2.0 * k * dx / v) ** 2)
                        iz = int(round(t / max(0.05, payload.dt_ns)))
                        if 0 <= iz < payload.samples_z:
                            vals.append(abs(arr[iz, ix]))
                if len(vals) >= 4:
                    va = np.array(vals)
                    denom = len(va) * float(np.sum(va * va))
                    if denom > 1e-8:
                        s = (float(np.sum(va)) ** 2) / denom * min(1.0, abs(arr[z0, x0]) + 0.1)
                        if s > best_score:
                            best_score, best_v = s, float(v)
    er = (0.299792458 / best_v) ** 2
    return {"velocity_m_per_ns": round(best_v, 3), "permittivity_er": round(er, 2), "score": round(best_score, 3)}


@app.post("/api/gpr/deconvolve")
def gpr_deconvolve(payload: BScanPayload):
    arr = np.array(payload.values, dtype=np.float64).reshape((payload.samples_z, payload.traces_x))
    out = arr.copy()
    for x in range(payload.traces_x):
        tr = arr[:, x]
        diff = np.diff(tr, prepend=tr[0])
        out[:, x] = 0.72 * tr + 0.28 * diff
    return {"traces_x": payload.traces_x, "samples_z": payload.samples_z, "values": out.ravel().tolist()}


class ContactPayload(BaseModel):
    ohms: List[float]


@app.post("/api/ert/contact-heatmap")
def ert_contact_heatmap(payload: ContactPayload):
    items = []
    for i, ohm in enumerate(payload.ohms):
        status = "good" if ohm < 2000 else ("moderate" if ohm <= 5000 else "poor")
        items.append({"electrode": f"E{i+1}", "ohm": round(ohm, 1), "status": status})
    return {"electrodes": items}


class JointVoxelPayload(BaseModel):
    void_val: float
    metal_val: float
    ferrous_val: float
    ip_val: float = 0.0


@app.post("/api/fusion/joint-invert")
def fusion_joint_invert(payload: JointVoxelPayload):
    non_ferrous = payload.metal_val * (1.0 - payload.ferrous_val * 0.85)
    conf = min(0.97, 0.45 * payload.void_val + 0.45 * non_ferrous + 0.1 * payload.ip_val)
    return {"confidence_pct": round(conf * 100, 1), "dual_confirmed": payload.void_val >= 0.32 and non_ferrous >= 0.3}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8091)
