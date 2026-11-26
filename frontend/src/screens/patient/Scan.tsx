import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PATIENT_ID, postForm, ScanResult } from "../../api";
import { Back, Bolt } from "../../components/Icons";

/** Step 1: live camera, take a photo of the label, send it to be read. */
export default function Scan() {
  const nav = useNavigate();
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [camError, setCamError] = useState<string | null>(null);
  const [frozen, setFrozen] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [torch, setTorch] = useState(false);
  const [torchOk, setTorchOk] = useState(false);

  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#000000");
    let cancelled = false;
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (cancelled) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play().catch(() => undefined);
        }
        const track = s.getVideoTracks()[0];
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const caps: any = track.getCapabilities?.() ?? {};
        setTorchOk(!!caps.torch);
        // Ask for continuous focus where the phone supports it: helps with small print.
        if (caps.focusMode?.includes?.("continuous")) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          track.applyConstraints({ advanced: [{ focusMode: "continuous" } as any] }).catch(() => undefined);
        }
      } catch {
        setCamError("Camera not available. You can choose a photo instead.");
      }
    })();
    return () => {
      cancelled = true;
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function toggleTorch() {
    const track = stream.current?.getVideoTracks()[0];
    if (!track) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await track.applyConstraints({ advanced: [{ torch: !torch } as any] }).catch(() => undefined);
    setTorch(!torch);
  }

  function capture() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext("2d")!.drawImage(v, 0, 0);
    setFrozen(c.toDataURL("image/jpeg", 0.85));
    c.toBlob((b) => b && send(b), "image/jpeg", 0.92);
  }

  function pick(f: File | undefined) {
    if (!f) return;
    setFrozen(URL.createObjectURL(f));
    send(f);
  }

  async function useSample() {
    const b = await fetch("/sample-label.jpg").then((r) => r.blob());
    setFrozen("/sample-label.jpg");
    send(b);
  }

  async function send(blob: Blob) {
    setReading(true);
    setError(null);
    const form = new FormData();
    form.append("image", blob, "label.jpg");
    try {
      const r = await postForm<ScanResult>(`/api/patients/${PATIENT_ID}/scan`, form);
      sessionStorage.setItem("careloop.scan", JSON.stringify(r));
      nav("/scan/confirm");
    } catch (e) {
      setError((e as Error).message);
      setFrozen(null);
    } finally {
      setReading(false);
    }
  }

  return (
    <div className="camera theme-azure">
      <video ref={video} playsInline muted />
      {frozen && <img className="frozen" src={frozen} alt="" />}
      <div className="frame" />
      <div className="top">
        <button className="round-btn" aria-label="Back" onClick={() => nav("/")}><Back color="#fff" /></button>
        <div style={{ textAlign: "center" }}>
          <div className="caption" style={{ color: "#fff", opacity: 0.85 }}>Step 1 of 4 · Scan</div>
          <div style={{ fontSize: 20, fontWeight: 800 }}>Scan your label</div>
        </div>
        <button className={`round-btn ${torch ? "on" : ""}`} aria-label="Light" onClick={toggleTorch}
          style={{ visibility: torchOk ? "visible" : "hidden", background: torch ? "#fff" : undefined }}>
          <Bolt color={torch ? "#111" : "#fff"} />
        </button>
      </div>
      <div className="hint">{camError ?? "Point at the label, hold still"}</div>
      {error && <div className="error" style={{ position: "relative", zIndex: 2, margin: "14px 20px 0" }}>{error}</div>}

      <div className="bottom">
        <button className="cam-side" onClick={() => file.current?.click()} aria-label="Choose a photo">Photo</button>
        <button className="shutter" aria-label="Take photo" onClick={capture} disabled={!!camError || reading} />
        <button className="cam-side" onClick={useSample} aria-label="Use the sample label">Sample</button>
        <input ref={file} type="file" accept="image/*" capture="environment" hidden onChange={(e) => pick(e.target.files?.[0])} />
      </div>

      {reading && (
        <div className="reading">
          <div className="scanline" />
          <div className="spinner" />
          Reading your label…
        </div>
      )}
    </div>
  );
}
