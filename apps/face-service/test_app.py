import unittest
from fastapi import HTTPException
import app as face_app


class TestFaceService(unittest.TestCase):
    def test_health_and_mediapipe_loaded(self) -> None:
        self.assertEqual(
            face_app.health(),
            {"status": "ok", "service": "face-service"},
        )
        self.assertIsNotNone(face_app.mp_face_detection)

    def test_ema_smooth(self) -> None:
        smoothed = face_app._ema_smooth([0.0, 1.0, 1.0], alpha=0.5)
        self.assertEqual(smoothed[0], 0.0)
        self.assertAlmostEqual(smoothed[1], 0.5)
        self.assertAlmostEqual(smoothed[2], 0.75)

    def test_rejects_invalid_range_and_url_scheme(self) -> None:
        with self.assertRaises(HTTPException) as ctx1:
            face_app.analyze_segment(
                face_app.AnalyzeSegmentRequest(start_sec=10, end_sec=5)
            )
        self.assertEqual(ctx1.exception.status_code, 400)

        with self.assertRaises(HTTPException) as ctx2:
            face_app.analyze_segment(
                face_app.AnalyzeSegmentRequest(
                    video_url="ftp://example.com/v.mp4",
                    start_sec=0,
                    end_sec=10,
                )
            )
        self.assertEqual(ctx2.exception.status_code, 400)


if __name__ == "__main__":
    unittest.main()
