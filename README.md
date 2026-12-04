# ✈️ 여행 일정 생성 앱 (Travel Planner)

가고 싶은 장소를 고르면 **여행 일수에 맞게 장소를 나누고, 하루 동선을 최적화하고, 영업시간까지 확인해** 일정을 만들어 주는 모바일 앱입니다.
인하공업전문대학 전공심화 캡스톤 프로젝트로 혼자 기획, 개발, 배포했습니다.

## 주요 기능
- **장소 검색**: Google Places API로 검색하고 지도에 마커 표시
- **일차 나누기**: 직접 구현한 K-means(k-means++ 초기화, 하루당 장소 수 상한과 하한 적용)로 가까운 장소끼리 묶어 일차별로 배정
- **동선 최적화**: Google Routes API로 하루 방문 순서와 이동 시간을 계산하고 지도에 경로선 표시
- **경로 대체 전략**: 자동차 경로가 없으면 도보로, 그것도 없으면 직선거리 기반 추정으로 대체해 어느 지역에서도 일정 생성
- **영업시간 검증**: 도착 예정 시각과 장소 영업시간을 비교해 문을 닫은 장소를 알려 줌
- **일정 수정**: 사용자가 순서를 바꾸면 다시 계산하고 검증
- **회원**: 이메일, Google, Kakao 로그인 (JWT), 여행 저장
- **보안**: 요청 횟수 제한(Rate Limit), 비밀번호 해시 저장

## 기술 스택
| 구분 | 기술 |
|---|---|
| App | React Native, Expo, Expo Router, TypeScript, react-native-maps |
| Server | Java 21, Spring Boot, Spring Data JPA |
| Database | MySQL 8.4 |
| 외부 API | Google Places API, Google Routes API |
| 배포 | AWS EC2, Docker Compose, Caddy(HTTPS 자동 인증서) |

## 구조
```
travel-planner/
├── app/      # React Native (Expo) 앱
└── server/   # Spring Boot API 서버
    ├── Dockerfile, docker-compose.yml   # MySQL + 서버 + Caddy
    └── src/main/java/...
        ├── place/     # 장소 검색, 상세, 영업시간
        ├── cluster/   # K-means 일차 나누기
        ├── route/     # 동선 최적화, 경로 대체
        ├── schedule/  # 일정 계산, 영업시간 검증
        ├── trip/      # 여행 저장
        └── auth/      # 로그인, JWT, 요청 제한
```

## API
| 기본 경로 | 설명 |
|---|---|
| `/api/places` | 장소 검색, 상세 정보 |
| `/api/cluster` | 장소를 일차별로 나누기 |
| `/api/routes` | 하루 동선 최적화 |
| `/api/schedule` | 일정 시각 계산, 영업시간 검증 |
| `/api/trips` | 여행 저장, 조회 |
| `/api/auth` | 회원가입, 로그인 |

## 개발 과정에서 내린 결정
- **클러스터링을 Python 서버 대신 Java로 직접 구현**: 서버를 하나로 유지해 배포와 관리를 단순하게 하기 위해서
- **주차별 전환 기준을 미리 정해 두고 진행**: 일정이 밀려도 어떤 기능을 단순화할지 바로 판단할 수 있도록
- **AWS EC2 + Docker Compose + Caddy로 배포**: 직접 서버를 운영하며 HTTPS와 요청 제한을 적용해 보기 위해서

## 진행 중
- 구글 플레이 출시 준비
- 사용자가 본인 API 키를 넣어 쓰는 LLM 기반 일정 재정렬 기능

## 실행 방법
```bash
# 서버
cd server
cp .env.example .env   # Google API 키, DB 정보, JWT 시크릿 입력
docker compose up -d

# 앱
cd app
npm install
npx expo start
```
