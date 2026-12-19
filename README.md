# 오류 0 알고리즘 학습지 생성기 · Zero-Error Worksheet Generator

LLM 없이 결정론적 알고리즘으로 100% 풀리는 낱말찾기·미로·연산 학습지를 만들고 정답 포함 인쇄·PDF 저장까지 해 주는 정적 PWA입니다. 모든 계산은 브라우저 안에서 일어나며 서버비가 0입니다.

- 라이브: https://jjoljjol.github.io/zero-error-worksheet/
- 브랜드: AIorSI
- 언어: English + 한국어 (`?lang=en`, `?lang=ko`, 상단 언어 버튼)
- 처리 방식: 서버 없음, 정적 GitHub Pages, 외부 전송·추적·계정 없음

## 기능

| 기능 | 내용 |
|---|---|
| 낱말찾기 | 격자 10×10(쉬움)·12×12(보통)·15×15(어려움), 테마 단어팩 5종(공룡·우주·바다·동물·음식), 직접 넣는 낱말, 8방향(난이도별 역방향 허용), 모든 낱말 칸별 검증, 남는 칸 채우기, 아이 이름 보너스 숨은 낱말 |
| 미로 | DFS 백트래킹 완전 미로 8×8·12×12·16×16, BFS로 시작→출구 도달·유일 경로 검증, 선택형 braid(순환로), 빨간 정답 경로 |
| 연산 | 1~4학년 프리셋, 덧셈·뺄셈·곱셈·나눗셈·혼합, 자릿수 1~3, 받아올림·받아내림 any/with/without, 문제 수 4~24, 문제와 정답 동시 생성 후 역연산 재검증 |
| 인쇄 | A4 문제지 1장 + 정답지 1장(`@media print`), 글꼴 크기 3단계, 저잉크 흑백, 정답지 토글, 브라우저 인쇄 → PDF 저장 |
| 공통 | 같은 seed = 같은 학습지, 모든 학습지 `verify()` 통과 후 표시, 오프라인 캐시(sw.js), 개인정보처리방침·이용약관 |
| 무료 공식 자료 | 하단 「공식 무료 문제지·강의·기출 모음」 — EBS 초등, EBS 중학프리미엄(가입 후 '프리패스 무료신청' 필요), 짜잔수학, 평가원 기출로 새 탭 링크만 연결(원문 복제·재배포 없음) |

## 구조

| 파일 | 역할 |
|---|---|
| `index.html`, `styles.css` | UI, SEO 메타·JSON-LD, 인쇄 스타일 |
| `app.js`, `app-core.js` | 화면 조립, 설정 저장(localStorage), 미리보기·인쇄·언어 전환 |
| `i18n.js` | EN/KR 문자열, 언어 감지 |
| `rng-core.js` | seed 해시·고정 PRNG·글자 유틸 |
| `wordsearch-core.js` | 낱말찾기 생성·검증 |
| `maze-core.js` | 미로 생성·검증 |
| `math-core.js` | 연산 생성·역연산 검증 |
| `worksheet-core.js` | 단일 진입점 `generateWorksheet()`·`verifyWorksheet()` |
| `data/themes.json` | 테마 단어팩(ko/en) |

## 실행

빌드가 필요 없습니다. 정적 서버로 엽니다.

```bash
python3 -m http.server 8080
# 브라우저에서 http://localhost:8080/ 열기
```

## 테스트

```bash
node --test
```

- 3종 생성기 × seed 1..100 검증(결정성, 변조 감지, 난이도 제약 포함)
- i18n 키 일치·`data-i18n` 키 존재
- 네트워크 호출·외부 스크립트·광고 자리·실명/이메일 금지·SEO 태그 검사

## 개인정보 · 약관

- 개인정보처리방침: [privacy.html](./privacy.html)
- 이용약관: [terms.html](./terms.html)

모든 처리는 브라우저 안에서 이루어지며 파일·위치·입력값을 서버로 보내지 않습니다. 광고 자리 2곳은 숨김 상태입니다.

## 라이선스

MIT · [LICENSE](./LICENSE)
