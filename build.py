#!/usr/bin/env python3
"""index.html의 <script integrity="..."> 지문(SHA-384)을 다시 계산합니다.
sec.js·app.js·meeting.js·lib/*.js·forms/ 를 고친 뒤에는 꼭 실행하세요:  python build.py
지문이 맞지 않는 스크립트는 브라우저가 실행하지 않습니다(바꿔치기 방지)."""
import base64, hashlib, pathlib, re, sys
root = pathlib.Path(__file__).resolve().parent
PAGES = ['index.html', 'pdf-editor/index.html']
def sri(m):
    src = m.group(1).split('?')[0]
    f = (html.parent / src).resolve()
    if root not in f.parents: sys.exit(f'잘못된 경로: {src}')
    d = base64.b64encode(hashlib.sha384(f.read_bytes()).digest()).decode()
    print(f'{src}: sha384-{d[:16]}…')
    v = hashlib.sha256(f.read_bytes()).hexdigest()[:10]  # 내용이 바뀌면 주소도 바뀜 → 예전 캐시와 섞이지 않음
    return f'<script src="{src}?v={v}" integrity="sha384-{d}" crossorigin="anonymous"></script>'
# app.js 가 필요할 때만 불러오는 도구(글자 판독 등)의 지문을 app.js 안에 넣음 → app.js 지문에도 함께 묶임
LAZY = ['lib/ocr/tesseract.min.js', 'lib/ocr/worker.min.js', 'lib/ocr/tesseract-core-simd-lstm.wasm.js',
        'lib/ocr/tesseract-core-lstm.wasm.js', 'lib/ocr/kor.traineddata.gz', 'lib/pdf-lib.min.js',
        'lib/qrcode.js', 'forms/meeting-minutes.pdf']
def b64sri(p): return 'sha384-' + base64.b64encode(hashlib.sha384((root / p).read_bytes()).digest()).decode()
app = root / 'app.js'
a = app.read_text(encoding='utf-8')
m = ',\n'.join(f"  '{p}':'{b64sri(p)}'" for p in LAZY)
a2, n = re.subn(r'/\*LIB-SRI\*/\{.*?\}/\*END-LIB-SRI\*/', lambda _: '/*LIB-SRI*/{\n' + m + '\n}/*END-LIB-SRI*/', a, flags=re.S)
if n != 1: sys.exit('app.js: LIB-SRI 자리를 찾지 못했습니다')
app.write_text(a2, encoding='utf-8'); print(f'app.js: 지연 로딩 도구 {len(LAZY)}개 지문 갱신')
for page in PAGES:
    html = root / page
    s = html.read_text(encoding='utf-8')
    s2, n = re.subn(r'<script src="([^"]+)" integrity="[^"]*" crossorigin="anonymous"></script>', sri, s)
    if re.search(r'<script(?![^>]*\bsrc=)', s2): sys.exit(f'{page}: 인라인 스크립트가 있습니다 (CSP 위반)')
    if re.search(r'\son[a-z]+\s*=\s*["\']', s2): sys.exit(f'{page}: 인라인 이벤트 속성이 있습니다 (CSP 위반)')
    html.write_text(s2, encoding='utf-8')
    print(f'{page}: {n}개 스크립트 지문 갱신')
