#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
우리 학교 실시간 포토월 & 방명록 로컬 서버 (School Photowall Server)
- 포토 & 3초 동영상 파일 영구 저장
- 방명록 게시글 및 방문자 통계 JSON 영구 저장
- 로컬 Wi-Fi 내 스마트폰 접속 지원
"""

import os
import sys
import json
import base64
import uuid
import socket
import datetime
from urllib.parse import urlparse, parse_qs
from http.server import HTTPServer, SimpleHTTPRequestHandler

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, "data")
UPLOADS_DIR = os.path.join(BASE_DIR, "uploads")
STATS_FILE = os.path.join(DATA_DIR, "stats.json")
POSTS_FILE = os.path.join(DATA_DIR, "posts.json")

os.makedirs(DATA_DIR, exist_ok=True)
os.makedirs(UPLOADS_DIR, exist_ok=True)

# 통계 초기 데이터 (사용자 요청: 오늘 방문객 427명, 방명록 작성 183개)
if not os.path.exists(STATS_FILE):
    with open(STATS_FILE, "w", encoding="utf-8") as f:
        json.dump({"visitors": 427, "postsCount": 183}, f, ensure_ascii=False, indent=2)

# 포스트 초기 데이터
if not os.path.exists(POSTS_FILE):
    # 기본 예시 데이터 몇 개 추가 (축제 분위기용)
    sample_posts = [
        {
            "id": "sample-1",
            "studentId": "20315",
            "name": "김민서",
            "message": "우리 반 부스 와플 완판 가자!! 🧇❤️ 축제 최고!",
            "shape": "circle",
            "mediaType": "none",
            "mediaUrl": None,
            "colorTheme": "christmas-red",
            "createdAt": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        },
        {
            "id": "sample-2",
            "studentId": "10104",
            "name": "이준호",
            "message": "밴드부 3시 버스킹 공연 많이 보러 와주세요 🎸❄️",
            "shape": "square",
            "mediaType": "none",
            "mediaUrl": None,
            "colorTheme": "mint-sky",
            "createdAt": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        },
        {
            "id": "sample-3",
            "studentId": "30521",
            "name": "박채원",
            "message": "고등학교 마지막 축제 ㅠㅠ 친구들아 사랑해 평생 가자 🎄✨",
            "shape": "triangle",
            "mediaType": "none",
            "mediaUrl": None,
            "colorTheme": "holly-green",
            "createdAt": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        }
    ]
    with open(POSTS_FILE, "w", encoding="utf-8") as f:
        json.dump(sample_posts, f, ensure_ascii=False, indent=2)

def get_stats():
    try:
        with open(STATS_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {"visitors": 427, "postsCount": 183}

def save_stats(stats):
    try:
        with open(STATS_FILE, "w", encoding="utf-8") as f:
            json.dump(stats, f, ensure_ascii=False, indent=2)
    except Exception as e:
        print(f"Error saving stats: {e}")

def get_posts():
    try:
        with open(POSTS_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return []

def save_posts(posts):
    try:
        with open(POSTS_FILE, "w", encoding="utf-8") as f:
            json.dump(posts, f, ensure_ascii=False, indent=2)
    except Exception as e:
        print(f"Error saving posts: {e}")

def get_local_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


class PhotowallHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def end_headers(self):
        # CORS 및 캐시 제어
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS, DELETE")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/stats":
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.end_headers()
            stats = get_stats()
            self.wfile.write(json.dumps(stats, ensure_ascii=False).encode("utf-8"))
            return

        if path == "/api/posts":
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.end_headers()
            posts = get_posts()
            self.wfile.write(json.dumps(posts, ensure_ascii=False).encode("utf-8"))
            return

        if path == "/api/network":
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.end_headers()
            ip = get_local_ip()
            data = {"ip": ip, "port": self.server.server_port, "url": f"http://{ip}:{self.server.server_port}"}
            self.wfile.write(json.dumps(data, ensure_ascii=False).encode("utf-8"))
            return

        # 정적 파일 또는 업로드 파일 서빙
        return super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path

        content_length = int(self.headers.get("Content-Length", 0))
        post_data = self.rfile.read(content_length)

        if path == "/api/stats/visit":
            stats = get_stats()
            stats["visitors"] = stats.get("visitors", 427) + 1
            save_stats(stats)
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.end_headers()
            self.wfile.write(json.dumps(stats, ensure_ascii=False).encode("utf-8"))
            return

        if path == "/api/posts":
            try:
                body = json.loads(post_data.decode("utf-8"))
            except Exception as e:
                self.send_response(400)
                self.end_headers()
                self.wfile.write(b'{"error": "Invalid JSON"}')
                return

            student_id = str(body.get("studentId", "")).strip()
            name = str(body.get("name", "")).strip()
            message = str(body.get("message", "")).strip()
            shape = body.get("shape", "circle")
            if shape not in ["circle", "square", "triangle"]:
                shape = "circle"

            media_type = body.get("mediaType", "none")  # 'image', 'video', 'none'
            media_data = body.get("mediaData")  # base64 data url
            color_theme = body.get("colorTheme", "christmas-red")

            if not student_id or not name:
                self.send_response(400)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.end_headers()
                self.wfile.write(json.dumps({"error": "학번과 이름을 반드시 입력해야 합니다."}).encode("utf-8"))
                return

            media_url = None
            if media_type in ["image", "video"] and media_data:
                try:
                    # data:[<mediatype>];base64,<data> 파싱
                    if "," in media_data:
                        header, b64_str = media_data.split(",", 1)
                    else:
                        header, b64_str = "", media_data

                    ext = "jpg"
                    if "video/mp4" in header or "video/webm" in header:
                        ext = "webm" if "webm" in header else "mp4"
                    elif "image/png" in header:
                        ext = "png"
                    elif "image/gif" in header:
                        ext = "gif"
                    elif "image/webp" in header:
                        ext = "webp"

                    filename = f"{uuid.uuid4().hex}.{ext}"
                    filepath = os.path.join(UPLOADS_DIR, filename)

                    with open(filepath, "wb") as f:
                        f.write(base64.b64decode(b64_str))

                    media_url = f"/uploads/{filename}"
                except Exception as e:
                    print(f"Error saving media file: {e}")
                    media_url = None

            new_post = {
                "id": str(uuid.uuid4()),
                "studentId": student_id,
                "name": name,
                "message": message,
                "shape": shape,
                "mediaType": media_type if media_url else "none",
                "mediaUrl": media_url,
                "colorTheme": color_theme,
                "createdAt": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            }

            posts = get_posts()
            posts.append(new_post)
            save_posts(posts)

            stats = get_stats()
            stats["postsCount"] = stats.get("postsCount", 183) + 1
            save_stats(stats)

            self.send_response(201)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.end_headers()
            self.wfile.write(json.dumps(new_post, ensure_ascii=False).encode("utf-8"))
            return

        self.send_response(404)
        self.end_headers()

def run_server(port=8080):
    server_address = ("", port)
    try:
        httpd = HTTPServer(server_address, PhotowallHandler)
    except OSError:
        port = 8081
        server_address = ("", port)
        httpd = HTTPServer(server_address, PhotowallHandler)

    local_ip = get_local_ip()
    print("=" * 60)
    print("🎄 우리 학교 실시간 포토월 & 방명록 로컬 서버 시작! ❄️")
    print(f"📍 로컬 브라우저 접속: http://localhost:{port}")
    print(f"📱 스마트폰/다른 기기 접속: http://{local_ip}:{port}")
    print("=" * 60)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n서버를 종료합니다.")
        httpd.server_close()

if __name__ == "__main__":
    port = 8080
    if len(sys.argv) > 1:
        try:
            port = int(sys.argv[1])
        except ValueError:
            pass
    run_server(port)

