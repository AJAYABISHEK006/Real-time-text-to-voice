from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

import os

from flask import Flask, jsonify, redirect, render_template, request, session, url_for


def create_app() -> Flask:
    app = Flask(__name__, static_folder='static', template_folder='templates')
    # SECRET_KEY should be set in production (environment variable).
    # Example (PowerShell):  $env:SECRET_KEY = "your-long-random-string"
    # Example (bash):        export SECRET_KEY="your-long-random-string"
    app.secret_key = os.environ.get('SECRET_KEY', 'dev')

    @app.get('/')
    def landing():
        return render_template('landing.html')

    @app.route('/login', methods=['GET', 'POST'])
    def login():
        if request.method == 'POST':
            email = (request.form.get('email') or '').strip().lower()
            password = request.form.get('password') or ''

            # Demo auth: accept any non-empty email/password
            if not email or not password:
                return render_template('login.html', error='Please enter email and password.'), 400

            session['user'] = {'email': email}
            return redirect(url_for('home'))

        return render_template('login.html')

    @app.get('/logout')
    def logout():
        session.clear()
        return redirect(url_for('landing'))

    def require_login():
        if not session.get('user'):
            return redirect(url_for('login'))
        return None

    @app.get('/home')
    def home():
        guard = require_login()
        if guard:
            return guard
        return render_template('home.html', user=session.get('user'))

    @dataclass
    class SummarizeRequest:
        text: str
        length: Literal['short', 'medium', 'detailed']

    def summarize_text(text: str, length: str) -> str:
        """Fast extractive summarizer.

        This avoids external APIs/LLMs and keeps the demo self-contained.
        """
        import re
        from collections import Counter

        cleaned = re.sub(r'\s+', ' ', (text or '')).strip()
        if not cleaned:
            return ''

        sentences = re.split(r'(?<=[.!?])\s+', cleaned)
        sentences = [s.strip() for s in sentences if s.strip()]
        if len(sentences) <= 2:
            return cleaned

        words = re.findall(r"[A-Za-z']+", cleaned.lower())
        stop = {
            'the','a','an','and','or','but','if','then','else','when','while','to','of','in','on','for','with','as',
            'is','are','was','were','be','been','being','by','at','from','it','this','that','these','those','you',
            'we','they','i','he','she','them','us','our','your','their','not','no','yes','do','does','did','done',
            'can','could','should','would','may','might','will','just','so','than','too','very'
        }
        content = [w for w in words if w not in stop and len(w) > 2]
        if not content:
            return ' '.join(sentences[: min(4, len(sentences))])

        freq = Counter(content)

        def score_sentence(s: str) -> float:
            ws = re.findall(r"[A-Za-z']+", s.lower())
            ws = [w for w in ws if w not in stop and len(w) > 2]
            if not ws:
                return 0.0
            return sum(freq.get(w, 0) for w in ws) / (len(ws) ** 0.5)

        ranked = [(i, score_sentence(s), s) for i, s in enumerate(sentences)]
        ranked.sort(key=lambda x: x[1], reverse=True)

        length_map = {'short': 2, 'medium': 4, 'detailed': 7}
        n = length_map.get(length, 4)
        n = max(1, min(n, len(sentences)))

        top = sorted(ranked[:n], key=lambda x: x[0])
        return ' '.join(s for _, _, s in top)

    @app.post('/api/summarize')
    def api_summarize():
        payload = request.get_json(silent=True) or {}
        text = (payload.get('text') or '').strip()
        length = (payload.get('length') or 'medium').strip().lower()

        if not text:
            return jsonify({'ok': False, 'error': 'Text is required.'}), 400

        summary = summarize_text(text, length)
        return jsonify({'ok': True, 'summary': summary, 'length': length})

    return app


if __name__ == '__main__':
    create_app().run(debug=True)
