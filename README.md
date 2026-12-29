# 마일리지환급표 — 자동차보험 마일리지 특약 & 만기 환급액 계산기

자동차보험 마일리지 특약(주행거리 할인)으로 만기에 돌려받을 환급액을 계산하는 웹툴.
Live: https://koreansumilim.github.io/car-insurance-rebate-calc/

## 기능

- **보험료·주행거리 입력**: 연간 예상 보험료(할인 대상 보험료, 만원), 현재 누적 주행거리(km), 경과 일수(일)
- **만기 예상 연환산 주행거리** = 누적 주행거리 ÷ 경과 일수 × 365
- **보험사 예시 프리셋 3종**(예시 수치 · 직접 편집 가능)
  - 삼성화재 Eco마일리지(개인 승용, 2026-04-11 기준): 2,000/34%, 3,000/28%, 5,000/23%, 7,000/21%, 10,000/12%, 12,000/5%, 15,000/1%
  - 현대해상 ECO마일리지(계기판 사진, 2026-03-21 기준): 1,000km 45.2% ~ 18,000km 2.2% (8단계)
  - KB손해보험(사진등록 하한, 2026-04-16 기준): 2,000km 33.6% ~ 15,000km 3.0%
- **판정 결과**: 해당 구간·환급률, 예상 환급액, 실질 연간/월간 보험료, 다음 구간까지 남은 거리와 추가 환급액("1,867km만 덜 타면 +34,000원 더 환급!")
- **구간별 환급액 비교 막대** (현재 구간 강조) + 구간표 직접 편집(추가·삭제·수정)
- **만기 사진 등록 체크리스트**: 가입 시·만기 시 계기판·차량번호판 4항목, 보험 시작일로 만기일·사진 등록 마감일 계산
- 결과 복사, localStorage 저장
- 관련 웹툴 링크: `car-tax-installment-calc` · `solar-battery-ev-calc` · `subscription-audit-calc`

## 기준·출처 (확인일 2026-12-30)

- 삼성화재 다이렉트 착 — 마일리지 특약 보험료 할인율: https://direct.samsungfire.com/mall/MP030102_001.html
- 삼성화재 — 마일리지 할인 특약(2026-04-11 보험시작일 기준 구간표): https://direct.samsungfire.com/mall/blog/auto/auto_insurance_info_20.html
- 삼성화재 — Eco마일리지특약 연환산 주행거리별 할인율: https://www.samsungfire.com/mysf/P_P01_05_09_102.html
- CarPrism — 자동차보험 마일리지 특약 보험사별 비교(2026-11-20): https://carprism.tmhub.co.kr/articles/car-insurance-mileage-rider-prepaid-vs-refund-tier-compare-2026.html
- 이투데이 — 車보험료 갱신 전 할인특약(2026-12-25): https://www.etoday.co.kr/news/view/2665168

환급률 프리셋은 예시 수치이며 실제 계약 조건(차종·연령·가입 시기·담보)에 따라 달라집니다. 참고용 모의계산, 보험·금융 자문 아님.

## 파일

- `index.html` — 페이지, SEO 메타, JSON-LD(WebApplication + FAQPage 8문항), 슬롯
- `config.js` — 배포 URL, `paidKit`(AI 부수익 진단기), `coupangMidBanner`/`coupangBanner`(enabled:false 슬롯)
- `app.js` — `PRESETS`(예시 구간표), `POLICY`, `calc` (공개 API `window.MileageRebate`)
- `styles.css` — 민트 · 버터옐로우 · 웜그레이, 스텝 카드 + 비교 막대 레이아웃
- `a2hs.js` — 공용 "홈 화면에 추가" 모듈(shared와 바이트 동일)
- `previews/og.png` — 1200×630
- `tests/verify.py` — Playwright 검증 + 독립 Python 모델

## 검증

```bash
cd projects/car-insurance-rebate-calc && python3 tests/verify.py
```

## 수익화 슬롯

- AI 부수익 1분 진단기 배너(`paidKit`, enabled: true) → https://koreansumilim.github.io/ai-income-finder/
- `coupangMidBanner`(입력 폼 아래 네이티브 팁 카드), `coupangBanner`(하단) — enabled: false, url: '' / 링크 발급 후 활성. 대가성 문구 포함
- GoatCounter `koreansumilim` 정적 태그 1회
