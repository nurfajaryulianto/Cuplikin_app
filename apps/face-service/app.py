from __future__ import annotations

import math
import os
import shutil
import tempfile
import urllib.request
from typing import Any, Literal

import cv2
import mediapipe as mp
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

app = FastAPI(title="Cuplikin Face Service")

mp_solutions: Any = getattr(mp, "solutions", None)
mp_face_detection: Any = (
    mp_solutions.face_detection if mp_solutions is not None else None
)


class AnalyzeSegmentRequest(BaseModel):
    video_path: str | None = None
    video_url: str | None = None
    start_sec: float = Field(ge=0)
    end_sec: float = Field(gt=0)
    mode: Literal["face_follow", "podcast_2_person"] = "face_follow"
    sample_fps: float = Field(default=3.0, ge=1.0, le=10.0)


class FaceKeyframe(BaseModel):
    t: float
    center_x: float
    center_y: float


class PodcastSpeakerBox(BaseModel):
    slot: Literal["top", "bottom"]
    center_x: float
    center_y: float


class AnalyzeSegmentResponse(BaseModel):
    detected: bool
    mode: str
    fallback_recommended: bool
    keyframes: list[FaceKeyframe] = Field(default_factory=list)
    speakers: list[PodcastSpeakerBox] = Field(default_factory=list)


def _resolve_video_file(req: AnalyzeSegmentRequest) -> tuple[str, bool]:
    if req.video_path and os.path.exists(req.video_path):
        return req.video_path, False
    if req.video_url:
        if not req.video_url.startswith(("http://", "https://")):
            raise HTTPException(
                status_code=400,
                detail="video_url harus menggunakan skema http atau https",
            )
        fd, temp_path = tempfile.mkstemp(suffix=".mp4", prefix="cuplikin-face-")
        os.close(fd)
        try:
            with urllib.request.urlopen(req.video_url, timeout=30) as resp, open(
                temp_path, "wb"
            ) as out_file:
                shutil.copyfileobj(resp, out_file)
            return temp_path, True
        except Exception as exc:
            if os.path.exists(temp_path):
                os.remove(temp_path)
            raise HTTPException(
                status_code=400,
                detail=f"Gagal mengunduh video dari URL: {exc}",
            ) from exc
    raise HTTPException(
        status_code=400,
        detail="video_path lokal atau video_url wajib diberikan",
    )


def _ema_smooth(values: list[float], alpha: float = 0.25) -> list[float]:
    if not values:
        return []
    out = [values[0]]
    for val in values[1:]:
        out.append(alpha * val + (1.0 - alpha) * out[-1])
    return out


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "face-service"}


@app.post("/analyze-segment", response_model=AnalyzeSegmentResponse)
def analyze_segment(req: AnalyzeSegmentRequest) -> AnalyzeSegmentResponse:
    if req.end_sec <= req.start_sec:
        raise HTTPException(status_code=400, detail="end_sec harus > start_sec")

    if mp_face_detection is None:
        return AnalyzeSegmentResponse(
            detected=False,
            mode=req.mode,
            fallback_recommended=True,
        )

    video_file, should_cleanup = _resolve_video_file(req)
    cap = cv2.VideoCapture(video_file)
    if not cap.isOpened():
        if should_cleanup and os.path.exists(video_file):
            os.remove(video_file)
        raise HTTPException(status_code=400, detail="Gagal membuka video")

    try:
        raw_fps = cap.get(cv2.CAP_PROP_FPS)
        fps = raw_fps if math.isfinite(raw_fps) and 0 < raw_fps <= 240 else 30.0
        step_sec = 1.0 / req.sample_fps
        raw_points: list[tuple[float, list[tuple[float, float, float]]]] = []

        with mp_face_detection.FaceDetection(
            model_selection=1, min_detection_confidence=0.55
        ) as detector:
            t = req.start_sec
            while t <= req.end_sec:
                frame_idx = int(t * fps)
                cap.set(cv2.CAP_PROP_POS_FRAMES, frame_idx)
                ok, frame = cap.read()
                if not ok:
                    break

                rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                res = detector.process(rgb)
                faces: list[tuple[float, float, float]] = []
                if res.detections:
                    for det in res.detections:
                        box = det.location_data.relative_bounding_box
                        cx = min(1.0, max(0.0, box.xmin + box.width / 2.0))
                        cy = min(1.0, max(0.0, box.ymin + box.height / 2.0))
                        area = max(0.0, box.width * box.height)
                        faces.append((cx, cy, area))

                raw_points.append((round(t - req.start_sec, 3), faces))
                t += step_sec

        if req.mode == "podcast_2_person":
            left_xs: list[float] = []
            left_ys: list[float] = []
            right_xs: list[float] = []
            right_ys: list[float] = []
            for _, faces in raw_points:
                if len(faces) >= 2:
                    ordered = sorted(faces, key=lambda f: f[0])
                    left_xs.append(ordered[0][0])
                    left_ys.append(ordered[0][1])
                    right_xs.append(ordered[-1][0])
                    right_ys.append(ordered[-1][1])

            if not left_xs or not right_xs:
                return AnalyzeSegmentResponse(
                    detected=False,
                    mode=req.mode,
                    fallback_recommended=True,
                )

            return AnalyzeSegmentResponse(
                detected=True,
                mode=req.mode,
                fallback_recommended=False,
                speakers=[
                    PodcastSpeakerBox(
                        slot="top",
                        center_x=round(sum(left_xs) / len(left_xs), 4),
                        center_y=round(sum(left_ys) / len(left_ys), 4),
                    ),
                    PodcastSpeakerBox(
                        slot="bottom",
                        center_x=round(sum(right_xs) / len(right_xs), 4),
                        center_y=round(sum(right_ys) / len(right_ys), 4),
                    ),
                ],
            )

        # face_follow: track dominant/active face with hysteresis & EMA smoothing
        times: list[float] = []
        xs: list[float] = []
        ys: list[float] = []
        last_cx = 0.5
        for rel_t, faces in raw_points:
            if not faces:
                continue
            # Prefer largest face near previous speaker to avoid sudden jumps
            chosen = max(
                faces,
                key=lambda f: f[2] - 0.15 * abs(f[0] - last_cx),
            )
            last_cx = chosen[0]
            times.append(rel_t)
            xs.append(chosen[0])
            ys.append(chosen[1])

        if not times:
            return AnalyzeSegmentResponse(
                detected=False,
                mode=req.mode,
                fallback_recommended=True,
            )

        smooth_x = _ema_smooth(xs, alpha=0.25)
        smooth_y = _ema_smooth(ys, alpha=0.25)
        keyframes = [
            FaceKeyframe(
                t=times[i],
                center_x=round(smooth_x[i], 4),
                center_y=round(smooth_y[i], 4),
            )
            for i in range(len(times))
        ]
        return AnalyzeSegmentResponse(
            detected=True,
            mode=req.mode,
            fallback_recommended=False,
            keyframes=keyframes,
        )
    finally:
        cap.release()
        if should_cleanup and os.path.exists(video_file):
            os.remove(video_file)
