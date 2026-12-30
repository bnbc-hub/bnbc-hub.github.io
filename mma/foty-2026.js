/* ============================================================================
 * BNBC 2026 올해의 경기(FOTY) 투표 모듈 (v166)
 * - 실제 2026년 검증된 MMA/UFC 경기 20선 (Sherdog / UFC.com / PFL / Forbes / Wikipedia)
 * - Tapology site: 검색은 인덱싱 제한으로 0건 반환되어 교차 검증 출처로 보강
 * - 순위 투표제: 1위(3점) · 2위(2점) · 3위(1점), 중복 선택 금지, 수정 가능
 * - PIN 로그인 멤버 전용 투표 제출 (서버 bcrypt 검증 RPC 연동)
 * ============================================================================ */
(function(root) {
  "use strict";

  var FOTY_2026_BOUTS = [
    {
      id: "gaethje-topuria-freedom250",
      event: "UFC Freedom 250",
      date: "2026-06-14",
      weight: "라이트급",
      fighterA: "저스틴 게이치",
      fighterB: "일리아 토푸리아",
      winner: "저스틴 게이치",
      method: "KO/TKO",
      methodDetail: "TKO (4R 종료 코너/닥터 스톱 · 5:00)",
      tags: ["UFC", "타이틀전", "FOTN", "KO/TKO"],
      awards: "Sherdog 2026 FOTY · UFC.com #1",
      summary: "백악관 남쪽 잔디밭에서 펼쳐진 타이틀전. 2라운드 바디샷 위기를 버틴 게이치가 3~4라운드 난타전을 뒤집으며 언디스퓨티드 챔피언에 올랐습니다.",
      sourceLabel: "Sherdog 2026 Fight of the Year",
      sourceUrl: "https://www.sherdog.com/news/articles/Sherdogs-2026-Fight-of-the-Year-204155"
    },
    {
      id: "van-taira-ufc328",
      event: "UFC 328",
      date: "2026-05-09",
      weight: "플라이급",
      fighterA: "조슈아 반",
      fighterB: "타이라 타츠로",
      winner: "조슈아 반",
      method: "KO/TKO",
      methodDetail: "TKO (타격 · R5 1:32)",
      tags: ["UFC", "타이틀전", "KO/TKO"],
      awards: "UFC.com #2 FOTY",
      summary: "초반 9분 타이라의 레슬링 공세를 버텨낸 반이 후반 타격으로 흐름을 되찾아 5라운드 바디샷 연계 TKO로 1차 방어에 성공했습니다.",
      sourceLabel: "UFC.com 2026 Awards",
      sourceUrl: "https://www.ufc.com/news/the-fights-ufccom-2026-awards"
    },
    {
      id: "hokit-blaydes-ufc327",
      event: "UFC 327",
      date: "2026-04-11",
      weight: "헤비급",
      fighterA: "조쉬 호킷",
      fighterB: "커티스 블레이즈",
      winner: "조쉬 호킷",
      method: "판정",
      methodDetail: "만장일치 판정 (UD)",
      tags: ["UFC", "판정"],
      awards: "UFC.com #3 FOTY",
      summary: "신예 호킷이 초반 라이트 훅으로 베테랑 블레이즈를 흔든 뒤 격렬한 타격 공방 끝에 만장일치 판정으로 도약의 발판을 마련했습니다.",
      sourceLabel: "UFC.com 2026 Awards",
      sourceUrl: "https://www.ufc.com/news/the-fights-ufccom-2026-awards"
    },
    {
      id: "yan-dvalishvili3-ufc333",
      event: "UFC 333",
      date: "2026-10-24",
      weight: "밴텀급",
      fighterA: "페트르 얀",
      fighterB: "메랍 드발리시빌리 3",
      winner: "페트르 얀",
      method: "판정",
      methodDetail: "만장일치 판정 (48-47×3 · R5 5:00)",
      tags: ["UFC", "타이틀전", "FOTN", "판정"],
      awards: "UFC.com #4 FOTY · 공식 FOTN",
      summary: "트릴로지 3차전. 초반 메랍의 압박을 막아낸 얀이 4라운드 15번의 테이크다운을 전원 방어하고 후반 유효타로 타이틀을 방어했습니다.",
      sourceLabel: "UFCalendar Official Stats",
      sourceUrl: "https://www.ufcalendar.com/events/ufc-333-2026-10-24/petr-yan-vs-merab-dvalishvili"
    },
    {
      id: "mcmillen-rahiki-noche",
      event: "Noche UFC: Silva vs. Delgado",
      date: "2026-09-12",
      weight: "페더급",
      fighterA: "토미 맥밀렌",
      fighterB: "마르완 라히키",
      winner: "토미 맥밀렌",
      method: "판정",
      methodDetail: "만장일치 판정 (29-28, 29-28, 29-27 · R3 5:00)",
      tags: ["UFC", "FOTN", "판정"],
      awards: "UFC.com #5(공동) · 공식 FOTN",
      summary: "두 무패 신예가 15분 내내 다운을 주고받은 혈전. 3라운드 컨트롤과 화력에서 앞선 맥밀렌이 12연승을 이어갔습니다.",
      sourceLabel: "Verdict MMA Scorecards",
      sourceUrl: "https://verdictmma.com/event/ufc--noche-ufc-silva-vs-delgado/fight/34"
    },
    {
      id: "gaethje-pimblett-ufc324",
      event: "UFC 324",
      date: "2026-01-24",
      weight: "라이트급",
      fighterA: "저스틴 게이치",
      fighterB: "패디 핌블렛",
      winner: "저스틴 게이치",
      method: "판정",
      methodDetail: "만장일치 판정 (48-47, 49-46, 49-46 · R5 5:00)",
      tags: ["UFC", "타이틀전", "판정"],
      awards: "UFC.com #5(공동) FOTY",
      summary: "2026년 첫 넘버링 메인이벤트 잠정 타이틀전. 5라운드 내내 난타전을 주고받은 끝에 게이치가 두 번째 잠정 벨트를 거머쥐었습니다.",
      sourceLabel: "UFC.com Official Results",
      sourceUrl: "https://www.ufc.com/news/ufc-324-results-gaethje-vs-pimblett-main-card-highlights-winners-interviews"
    },
    {
      id: "van-pantoja2-ufc331",
      event: "UFC 331",
      date: "2026-09-19",
      weight: "플라이급",
      fighterA: "조슈아 반",
      fighterB: "알렉산드레 판토자 2",
      winner: "조슈아 반",
      method: "판정",
      methodDetail: "만장일치 판정 (49-46, 48-47, 50-45 · R5 5:00)",
      tags: ["UFC", "타이틀전", "판정"],
      awards: "UFC.com #5(공동) FOTY",
      summary: "1차전 부상 논란을 잠재운 재대결. 유효타 181-147의 치열한 5라운드 승부 끝에 조슈아 반이 2차 방어에 성공했습니다.",
      sourceLabel: "UFC.com Official Scorecards",
      sourceUrl: "https://www.ufc.com/news/cryptocom-ufc-331-van-vs-pantoja-2-official-scorecards"
    },
    {
      id: "pimblett-bsd-ufc329",
      event: "UFC 329",
      date: "2026-07-11",
      weight: "라이트급",
      fighterA: "패디 핌블렛",
      fighterB: "브누아 생드니",
      winner: "패디 핌블렛",
      method: "SUB",
      methodDetail: "SUB (변형 페루비안 넥타이 · R1 0:52)",
      tags: ["UFC", "SUB"],
      awards: "Sherdog 2026 Submission of the Year",
      summary: "생드니의 테이크다운을 길로틴→브라보→변형 페루비안 넥타이로 연쇄 전환해 단 52초 만에 기절시킨 2026년 최고의 서브미션입니다.",
      sourceLabel: "Sherdog 2026 Submission of the Year",
      sourceUrl: "https://www.sherdog.com/news/articles/Sherdogs-2026-Submission-of-the-Year-204154"
    },
    {
      id: "strickland-chimaev-ufc328",
      event: "UFC 328",
      date: "2026-05-09",
      weight: "미들급",
      fighterA: "션 스트릭랜드",
      fighterB: "함자트 치마예프",
      winner: "션 스트릭랜드",
      method: "판정",
      methodDetail: "스플릿 판정 (47-48, 48-47, 48-47 · R5 5:00)",
      tags: ["UFC", "타이틀전", "판정"],
      awards: "2026 최대 이변 타이틀전",
      summary: "압도적 언더독 스트릭랜드가 치마예프와의 5라운드 접전 끝에 스플릿 판정으로 미들급 2회 챔피언에 복귀했습니다.",
      sourceLabel: "UFC.com UFC 328 Results",
      sourceUrl: "https://www.ufc.com/news/ufc-328-chimaev-vs-strickland-results-highlights-main-card-winners-interviews-newark"
    },
    {
      id: "lopes-oliveira-ufc335",
      event: "UFC 335",
      date: "2026-12-12",
      weight: "라이트급",
      fighterA: "디에고 로페스",
      fighterB: "찰스 올리베이라",
      winner: "디에고 로페스",
      method: "KO/TKO",
      methodDetail: "KO (R1 0:58)",
      tags: ["UFC", "타이틀전", "KO/TKO"],
      awards: "BMF 타이틀전 · 1R 충격 KO",
      summary: "연말 최대 이벤트에서 로페스가 전설 찰스 올리베이라를 1라운드 58초 만에 꺾고 BMF 벨트를 차지했습니다.",
      sourceLabel: "UFC 2026 Year in Review",
      sourceUrl: "https://www.lastmanstandingofficial.com/blog/ufc-2026-year-in-review"
    },
    {
      id: "pereira-pavlovich-ufc335",
      event: "UFC 335",
      date: "2026-12-12",
      weight: "헤비급",
      fighterA: "알렉스 페레이라",
      fighterB: "세르게이 파블로비치",
      winner: "알렉스 페레이라",
      method: "KO/TKO",
      methodDetail: "KO (R2)",
      tags: ["UFC", "KO/TKO"],
      awards: "헤비급 화력전 KO",
      summary: "헤비급 무대에 나선 페레이라가 강타자 파블로비치를 2라운드 KO로 쓰러뜨리며 존재감을 각인시켰습니다.",
      sourceLabel: "UFC 2026 Year in Review",
      sourceUrl: "https://www.lastmanstandingofficial.com/blog/ufc-2026-year-in-review"
    },
    {
      id: "stirling-prochazka-ufcqatar",
      event: "UFC Fight Night: Procházka vs. Stirling",
      date: "2026-11-21",
      weight: "라이트헤비급",
      fighterA: "나바호 스털링",
      fighterB: "이리 프로차스카",
      winner: "나바호 스털링",
      method: "KO/TKO",
      methodDetail: "KO (라이트 훅 · R2 4:58)",
      tags: ["UFC", "KO/TKO"],
      awards: "Sherdog 2026 Breakthrough Moment",
      summary: "연간 4연속 KO 피니시의 정점. 2라운드 종료 2초 전 라이트 훅으로 전 챔피언 프로차스카를 잠재웠습니다.",
      sourceLabel: "Sherdog Breakthrough Fighter 2026",
      sourceUrl: "https://www.sherdog.com/news/articles/Sherdogs-2026-Breakthrough-Fighter-of-the-Year-204105"
    },
    {
      id: "holloway-mcgregor-ufc329",
      event: "UFC 329",
      date: "2026-07-11",
      weight: "라이트급",
      fighterA: "맥스 할로웨이",
      fighterB: "코너 맥그리거",
      winner: "맥스 할로웨이",
      method: "KO/TKO",
      methodDetail: "KO/TKO (R1 1:09)",
      tags: ["UFC", "KO/TKO"],
      awards: "화제의 리매치 1R 피니시",
      summary: "13년 만의 리매치에서 할로웨이가 시작 1분 9초 만에 TKO/KO 승리를 거두며 화제를 모았습니다.",
      sourceLabel: "Kalshi UFC 329 Results",
      sourceUrl: "https://kalshi.com/ufc/ufc-329"
    },
    {
      id: "royval-kavanagh-ufc329",
      event: "UFC 329",
      date: "2026-07-11",
      weight: "플라이급",
      fighterA: "브랜던 로이발",
      fighterB: "로너 카바나",
      winner: "브랜던 로이발",
      method: "SUB",
      methodDetail: "SUB (R3 3:40)",
      tags: ["UFC", "SUB"],
      awards: "UFC.com FOTY 득표작",
      summary: "로이발이 무서운 신예 카바나와 3라운드 접전 끝에 서브미션으로 극적인 마침표를 찍었습니다.",
      sourceLabel: "Kalshi UFC 329 Results",
      sourceUrl: "https://kalshi.com/ufc/ufc-329"
    },
    {
      id: "tarin-kareckaite-mexico",
      event: "UFC Fight Night Mexico City",
      date: "2026-02-28",
      weight: "여성 플라이급",
      fighterA: "레지나 타린",
      fighterB: "에르네스타 카레츠카이테",
      winner: "레지나 타린",
      method: "판정",
      methodDetail: "만장일치 판정 (29-28×3 · R3 5:00)",
      tags: ["UFC", "FOTN", "판정"],
      awards: "공식 Fight of the Night",
      summary: "멕시코시티 홈 팬 앞에서 3라운드 내내 쉼 없는 타격 교환을 펼쳐 공식 FOTN 보너스를 거머쥔 명승부입니다.",
      sourceLabel: "Forbes UFC Mexico Results",
      sourceUrl: "https://www.forbes.com/sites/brianmazique/2026/02/28/ufc-mexico-2026-results-bonus-winners-and-highlights/"
    },
    {
      id: "bilostenniy-nemkov-pfldubai",
      event: "PFL Dubai: Nemkov vs. Bilostenniy",
      date: "2026-11-14",
      weight: "헤비급",
      fighterA: "세르게이 빌로스텐니",
      fighterB: "바딤 넴코프",
      winner: "세르게이 빌로스텐니",
      method: "판정",
      methodDetail: "만장일치 판정 (R5 5:00)",
      tags: ["타 단체", "타이틀전", "판정"],
      awards: "PFL 헤비급 챔피언전",
      summary: "두바이에서 열린 PFL 헤비급 타이틀전. 5라운드 파워 공방 끝에 빌로스텐니가 넴코프를 꺾고 챔피언에 올랐습니다.",
      sourceLabel: "Wikipedia / PFL Official",
      sourceUrl: "https://en.wikipedia.org/wiki/Sergey_Bilostenniy"
    },
    {
      id: "oneill-fernandes-seattle",
      event: "UFC Seattle",
      date: "2026-03-28",
      weight: "여성 플라이급",
      fighterA: "케이시 오닐",
      fighterB: "가브리엘라 페르난데스",
      winner: "케이시 오닐",
      method: "KO/TKO",
      methodDetail: "KO/TKO (R1 3:11)",
      tags: ["UFC", "KO/TKO"],
      awards: "Sherdog Ms. All-Violence 2026",
      summary: "18개월 공백을 깨고 복귀한 오닐이 케이지 근처 날카로운 원투 콤비네이션으로 1라운드 KO를 터뜨렸습니다.",
      sourceLabel: "Sherdog Ms. All-Violence 2026",
      sourceUrl: "https://www.sherdog.com/news/articles/Sherdogs-2026-Ms-AllViolence-204114"
    },
    {
      id: "oneill-moura-ufc331",
      event: "UFC 331",
      date: "2026-09-19",
      weight: "여성 플라이급",
      fighterA: "케이시 오닐",
      fighterB: "에두아르다 모라",
      winner: "케이시 오닐",
      method: "SUB",
      methodDetail: "SUB (암바 · R1 3:22)",
      tags: ["UFC", "SUB"],
      awards: "Sherdog Ms. All-Violence 2026",
      summary: "하위 포지션에서 상대를 띄워 전환한 뒤 깔끔한 암바로 1라운드 탭아웃을 받아낸 그래플링 명장면입니다.",
      sourceLabel: "Sherdog Ms. All-Violence 2026",
      sourceUrl: "https://www.sherdog.com/news/articles/Sherdogs-2026-Ms-AllViolence-204114"
    },
    {
      id: "bilostenniy-ferreira-pfl",
      event: "PFL Sioux Falls",
      date: "2026-05-02",
      weight: "헤비급",
      fighterA: "세르게이 빌로스텐니",
      fighterB: "헤난 페레이라",
      winner: "세르게이 빌로스텐니",
      method: "KO/TKO",
      methodDetail: "TKO (펀치 · R3 1:56)",
      tags: ["타 단체", "KO/TKO"],
      awards: "PFL 헤비급 명승부",
      summary: "강력한 피지컬의 페레이라를 상대로 끝까지 맞불을 놓아 3라운드 펀치 TKO로 제압한 PFL 빅매치입니다.",
      sourceLabel: "Wikipedia / PFL Official",
      sourceUrl: "https://en.wikipedia.org/wiki/Sergey_Bilostenniy"
    },
    {
      id: "volk-lopes-ufc325",
      event: "UFC 325",
      date: "2026-02-01",
      weight: "페더급",
      fighterA: "알렉산더 볼카노프스키",
      fighterB: "디에고 로페스",
      winner: "알렉산더 볼카노프스키",
      method: "판정",
      methodDetail: "승리 (시드니 메인이벤트)",
      tags: ["UFC", "타이틀전", "판정"],
      awards: "호주 시드니 메인이벤트",
      summary: "시드니 홈 팬들 앞에서 베테랑 볼카노프스키가 특유의 거리 조절과 노련한 운영으로 로페스를 다시 제압했습니다.",
      sourceLabel: "Wikipedia 2026 in UFC",
      sourceUrl: "https://en.wikipedia.org/wiki/2026_in_UFC"
    }
  ];

  var FILTER_CHIPS = ["전체", "UFC", "타 단체", "타이틀전", "FOTN", "KO/TKO", "SUB", "판정"];
  var RANK_POINTS = { 1: 3, 2: 2, 3: 1 };

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function validateFotyBallot2026(first, second, third) {
    var f = String(first || "").trim();
    var s = String(second || "").trim();
    var t = String(third || "").trim();
    if (!f || !s || !t) {
      return { ok: false, error: "INCOMPLETE_BALLOT", message: "1위, 2위, 3위 경기를 모두 선택해 주세요." };
    }
    if (f === s || f === t || s === t) {
      return { ok: false, error: "DUPLICATE_BOUT", message: "같은 경기를 중복으로 선택할 수 없습니다." };
    }
    return { ok: true, first: f, second: s, third: t };
  }

  function scoreFotyVotes2026(votes, bouts) {
    var boutList = Array.isArray(bouts) ? bouts : FOTY_2026_BOUTS;
    var map = {};
    for (var i = 0; i < boutList.length; i++) {
      var b = boutList[i];
      map[b.id] = {
        id: b.id,
        bout: b,
        points: 0,
        first: 0,
        second: 0,
        third: 0,
        totalVotes: 0
      };
    }
    var list = Array.isArray(votes) ? votes : [];
    for (var j = 0; j < list.length; j++) {
      var v = list[j];
      if (!v) continue;
      if (v.first_bout_id && map[v.first_bout_id]) {
        map[v.first_bout_id].points += 3;
        map[v.first_bout_id].first += 1;
        map[v.first_bout_id].totalVotes += 1;
      }
      if (v.second_bout_id && map[v.second_bout_id]) {
        map[v.second_bout_id].points += 2;
        map[v.second_bout_id].second += 1;
        map[v.second_bout_id].totalVotes += 1;
      }
      if (v.third_bout_id && map[v.third_bout_id]) {
        map[v.third_bout_id].points += 1;
        map[v.third_bout_id].third += 1;
        map[v.third_bout_id].totalVotes += 1;
      }
    }
    var rows = Object.keys(map).map(function(k) { return map[k]; });
    rows.sort(function(a, b) {
      if (b.points !== a.points) return b.points - a.points;
      if (b.first !== a.first) return b.first - a.first;
      if (b.second !== a.second) return b.second - a.second;
      if (b.third !== a.third) return b.third - a.third;
      return String(b.bout.date || "").localeCompare(String(a.bout.date || ""));
    });
    return rows;
  }

  function filterBouts(bouts, filterTag, searchText) {
    var tag = filterTag || "전체";
    var q = String(searchText || "").trim().toLowerCase();
    return (Array.isArray(bouts) ? bouts : FOTY_2026_BOUTS).filter(function(b) {
      if (tag !== "전체" && b.tags.indexOf(tag) === -1) return false;
      if (!q) return true;
      var hay = [b.event, b.weight, b.fighterA, b.fighterB, b.method, b.methodDetail, b.awards, b.summary].join(" ").toLowerCase();
      return hay.indexOf(q) !== -1;
    });
  }

  function getBoutById(id) {
    for (var i = 0; i < FOTY_2026_BOUTS.length; i++) {
      if (FOTY_2026_BOUTS[i].id === id) return FOTY_2026_BOUTS[i];
    }
    return null;
  }

  function getAuthSession() {
    try {
      if (root.BNBC_AUTH && typeof root.BNBC_AUTH.getSession === "function") {
        var s = root.BNBC_AUTH.getSession();
        if (s && s.nickname && s.pin) return s;
      }
      if (root.BNBC_SUPABASE_LIVE && typeof root.BNBC_SUPABASE_LIVE.getAuthenticatedMember === "function") {
        var m = root.BNBC_SUPABASE_LIVE.getAuthenticatedMember();
        if (m && m.nickname && m.pin) return m;
      }
    } catch (e) {}
    return null;
  }

  var state = {
    containerId: "tab-foty-2026",
    mounted: false,
    filter: "전체",
    search: "",
    ballot: { 1: "", 2: "", 3: "" },
    votes: [],
    totalMembers: 10,
    dbStatus: "idle", // idle | loading | ok | missing_sql | error
    dbMsg: "",
    submitting: false,
    submitMsg: "",
    submitOk: false,
    showIndividual: false
  };

  function normNick(s) {
    return String(s || "").toLowerCase().replace(/[\s_]+/g, "");
  }

  function findMyVote(session) {
    if (!session) return null;
    var n = normNick(session.nickname);
    for (var i = 0; i < state.votes.length; i++) {
      if (normNick(state.votes[i].nickname) === n || normNick(state.votes[i].member_id) === n) {
        return state.votes[i];
      }
    }
    return null;
  }

  function callRpc(name, bodyObj) {
    var live = root.BNBC_SUPABASE_LIVE;
    if (!live || !live.url || typeof fetch !== "function") {
      return Promise.reject({ code: "NO_CLIENT", message: "DB 클라이언트가 준비되지 않았습니다." });
    }
    var headers = (typeof live.getHeaders === "function") ? live.getHeaders() : { "Content-Type": "application/json" };
    return fetch(live.url + "/rest/v1/rpc/" + name, {
      method: "POST",
      headers: headers,
      body: JSON.stringify(bodyObj || {})
    }).then(function(res) {
      if (res.status === 404) {
        return Promise.reject({ code: "MISSING_SQL", message: "DB 연결 대기 중 (sql/bnbc_foty_2026_v166.sql 1회 실행 안내)" });
      }
      return res.json().catch(function() { return {}; }).then(function(data) {
        if (!res.ok) {
          var msg = (data && (data.message || data.hint)) || ("HTTP " + res.status);
          if (/Could not find the function|schema cache/i.test(msg)) {
            return Promise.reject({ code: "MISSING_SQL", message: "DB 연결 대기 중 (sql/bnbc_foty_2026_v166.sql 1회 실행 안내)" });
          }
          return Promise.reject({ code: "HTTP_ERR", message: msg });
        }
        return data;
      });
    });
  }

  function fetchVotes() {
    state.dbStatus = "loading";
    render();
    return callRpc("get_bnbc_foty_votes_2026", {}).then(function(res) {
      if (res && res.ok) {
        state.votes = Array.isArray(res.votes) ? res.votes : [];
        state.totalMembers = Number(res.total_members) || 10;
        state.dbStatus = "ok";
        state.dbMsg = "";
        var sess = getAuthSession();
        var mine = findMyVote(sess);
        if (mine && !state.ballot[1] && !state.ballot[2] && !state.ballot[3]) {
          state.ballot = { 1: mine.first_bout_id, 2: mine.second_bout_id, 3: mine.third_bout_id };
        }
      } else {
        state.dbStatus = "error";
        state.dbMsg = (res && res.message) || "집계 데이터를 불러오지 못했습니다.";
      }
      render();
    }).catch(function(err) {
      if (err && err.code === "MISSING_SQL") {
        state.dbStatus = "missing_sql";
        state.dbMsg = err.message;
      } else {
        state.dbStatus = "error";
        state.dbMsg = (err && err.message) || "네트워크 연결을 확인해 주세요.";
      }
      render();
    });
  }

  function assignRank(boutId, rank) {
    var session = getAuthSession();
    if (!session) {
      state.submitOk = false;
      state.submitMsg = "PIN 로그인 후 순위를 선택할 수 있습니다.";
      render();
      if (root.BNBC_AUTH && typeof root.BNBC_AUTH.openLoginModal === "function") {
        root.BNBC_AUTH.openLoginModal();
      }
      return { ok: false, error: "UNAUTHENTICATED" };
    }
    var r = Number(rank);
    if (r !== 1 && r !== 2 && r !== 3) return { ok: false };
    // 이미 다른 순위에 선택된 같은 경기는 해제해 중복 방지
    [1, 2, 3].forEach(function(k) {
      if (k !== r && state.ballot[k] === boutId) state.ballot[k] = "";
    });
    state.ballot[r] = (state.ballot[r] === boutId) ? "" : boutId;
    state.submitMsg = "";
    render();
    return { ok: true, ballot: state.ballot };
  }

  function clearSlot(rank) {
    state.ballot[rank] = "";
    state.submitMsg = "";
    render();
  }

  function submitVote() {
    var session = getAuthSession();
    if (!session) {
      state.submitOk = false;
      state.submitMsg = "투표 제출은 4자리 PIN 로그인 후 가능합니다.";
      render();
      if (root.BNBC_AUTH && typeof root.BNBC_AUTH.openLoginModal === "function") {
        root.BNBC_AUTH.openLoginModal();
      }
      return Promise.resolve({ ok: false, error: "UNAUTHENTICATED" });
    }
    var v = validateFotyBallot2026(state.ballot[1], state.ballot[2], state.ballot[3]);
    if (!v.ok) {
      state.submitOk = false;
      state.submitMsg = v.message;
      render();
      return Promise.resolve(v);
    }
    state.submitting = true;
    state.submitMsg = "서버 PIN 확인 및 투표 저장 중…";
    state.submitOk = true;
    render();
    return callRpc("submit_bnbc_foty_vote_2026", {
      p_nickname: session.nickname,
      p_pin: session.pin,
      p_first: v.first,
      p_second: v.second,
      p_third: v.third
    }).then(function(res) {
      state.submitting = false;
      if (res && res.ok) {
        state.submitOk = true;
        state.submitMsg = session.nickname + "님의 2026 올해의 경기 투표가 저장되었습니다.";
        return fetchVotes();
      }
      state.submitOk = false;
      state.submitMsg = (res && res.message) || "투표 저장에 실패했습니다.";
      render();
    }).catch(function(err) {
      state.submitting = false;
      state.submitOk = false;
      if (err && err.code === "MISSING_SQL") {
        state.dbStatus = "missing_sql";
        state.dbMsg = err.message;
        state.submitMsg = "DB 테이블 배포 전입니다. sql/bnbc_foty_2026_v166.sql 실행 후 투표할 수 있습니다.";
      } else {
        state.submitMsg = (err && err.message) || "저장 중 오류가 발생했습니다.";
      }
      render();
    });
  }

  function render() {
    var rootEl = document.getElementById(state.containerId);
    if (!rootEl) return;

    var session = getAuthSession();
    var myVote = findMyVote(session);
    var scored = scoreFotyVotes2026(state.votes, FOTY_2026_BOUTS);
    var leader = (scored.length && scored[0].points > 0) ? scored[0] : null;
    var maxPts = leader ? leader.points : 1;
    var filtered = filterBouts(FOTY_2026_BOUTS, state.filter, state.search);

    var bannerHtml = "";
    if (state.dbStatus === "missing_sql") {
      bannerHtml = '<div class="foty-banner warn"><div><strong>DB 연결 대기 중</strong> — Supabase SQL Editor에서 <code>sql/bnbc_foty_2026_v166.sql</code>을 1회 실행하면 실시간 투표·집계가 활성화됩니다.</div><button type="button" class="seg-btn" data-foty-act="refresh">다시 확인</button></div>';
    } else if (state.dbStatus === "error") {
      bannerHtml = '<div class="foty-banner warn"><div><strong>집계 조회 오류</strong> — ' + escapeHtml(state.dbMsg) + '</div><button type="button" class="seg-btn" data-foty-act="refresh">재시도</button></div>';
    } else if (!session) {
      bannerHtml = '<div class="foty-banner"><div>후보 경기와 실시간 집계는 누구나 볼 수 있습니다. <strong>투표 선택·제출은 PIN 로그인 유저 전용</strong>입니다.</div><button type="button" class="action-btn" data-foty-act="login">PIN 로그인</button></div>';
    } else {
      bannerHtml = '<div class="foty-banner ok"><div><strong>' + escapeHtml(session.nickname) + '</strong>님 인증 완료 · 1위(3점) · 2위(2점) · 3위(1점)를 골라 제출하세요. (언제든 수정 가능)</div><button type="button" class="seg-btn" data-foty-act="refresh">집계 새로고침</button></div>';
    }

    var myStatusTitle = !session ? "로그인 필요" : (myVote ? "투표 완료" : "미투표");
    var myStatusSub = !session ? "상단 PIN 로그인 후 참여" : (myVote ? (myVote.nickname + "님 · 수정 가능") : "1위·2위·3위를 선택해 주세요");
    var leaderTitle = leader ? (leader.bout.fighterA + " vs " + leader.bout.fighterB) : "집계 대기";
    var leaderSub = leader ? (leader.points + "점 (1위 " + leader.first + " · 2위 " + leader.second + " · 3위 " + leader.third + ")") : "첫 투표를 기다리는 중입니다";

    var slotsHtml = [1, 2, 3].map(function(r) {
      var bid = state.ballot[r];
      var b = bid ? getBoutById(bid) : null;
      var pts = RANK_POINTS[r];
      return '<div class="foty-slot s' + r + '">' +
        '<div class="foty-slot-head"><span>' + r + '위 (' + pts + '점)</span>' +
        (b ? '<button type="button" class="foty-clear-btn" data-foty-clear="' + r + '">해제</button>' : '') +
        '</div>' +
        (b
          ? '<div class="foty-slot-name">' + escapeHtml(b.fighterA) + ' vs ' + escapeHtml(b.fighterB) + '</div><div class="foty-slot-meta">' + escapeHtml(b.event) + ' · ' + escapeHtml(b.date) + '</div>'
          : '<div class="foty-slot-name" style="color:#94a3b8;font-weight:600;">아래 후보 카드에서 선택</div><div class="foty-slot-meta">중복 선택 불가</div>') +
        '</div>';
    }).join("");

    var chipsHtml = FILTER_CHIPS.map(function(c) {
      return '<button type="button" class="foty-chip' + (state.filter === c ? ' active' : '') + '" data-foty-filter="' + escapeHtml(c) + '">' + escapeHtml(c) + '</button>';
    }).join("");

    var cardsHtml = filtered.length ? filtered.map(function(b) {
      var selRank = state.ballot[1] === b.id ? 1 : (state.ballot[2] === b.id ? 2 : (state.ballot[3] === b.id ? 3 : 0));
      var badges = [];
      badges.push('<span class="foty-badge ' + (b.tags.indexOf("UFC") !== -1 ? "ufc" : "other") + '">' + (b.tags.indexOf("UFC") !== -1 ? "UFC" : "타 단체") + '</span>');
      if (b.tags.indexOf("타이틀전") !== -1) badges.push('<span class="foty-badge title">타이틀전</span>');
      if (b.tags.indexOf("FOTN") !== -1) badges.push('<span class="foty-badge fotn">FOTN</span>');
      badges.push('<span class="foty-badge method">' + escapeHtml(b.method) + '</span>');
      return '<article class="foty-bout-card' + (selRank ? ' sel-' + selRank : '') + '">' +
        '<div class="foty-badges">' + badges.join("") + '</div>' +
        '<div class="foty-matchup">' + escapeHtml(b.fighterA) + ' <span style="color:#94a3b8;font-weight:600;">vs</span> ' + escapeHtml(b.fighterB) + '</div>' +
        '<div class="foty-meta">' + escapeHtml(b.event) + ' · ' + escapeHtml(b.date) + ' · ' + escapeHtml(b.weight) + '</div>' +
        '<div class="foty-meta" style="color:#1e293b;">승자: <strong>' + escapeHtml(b.winner) + '</strong> · ' + escapeHtml(b.methodDetail) + '</div>' +
        '<p class="foty-summary">' + escapeHtml(b.summary) + '</p>' +
        '<a class="foty-src-link" href="' + escapeHtml(b.sourceUrl) + '" target="_blank" rel="noopener noreferrer">출처: ' + escapeHtml(b.sourceLabel) + ' ↗</a>' +
        '<div class="foty-rank-btns">' +
        [1, 2, 3].map(function(rk) {
          var isAct = selRank === rk;
          return '<button type="button" class="foty-rbtn' + (isAct ? ' active-' + rk : '') + '" data-foty-pick="' + escapeHtml(b.id) + '" data-foty-rank="' + rk + '"' + (session ? '' : ' disabled title="PIN 로그인 필요"') + '>' + rk + '위 (' + RANK_POINTS[rk] + '점)</button>';
        }).join("") +
        '</div>' +
        '</article>';
    }).join("") : '<div style="padding:28px;text-align:center;color:#64748b;grid-column:1/-1;">조건에 맞는 후보 경기가 없습니다.</div>';

    var rankedWithVotes = scored.filter(function(r) { return r.points > 0; });
    var standingsHtml = rankedWithVotes.length ? rankedWithVotes.map(function(r, idx) {
      var pos = idx + 1;
      var posCls = pos <= 3 ? (" p" + pos) : "";
      var pct = Math.max(4, Math.round((r.points / maxPts) * 100));
      return '<div class="foty-rank-row">' +
        '<div class="foty-rank-top">' +
        '<span class="foty-rank-pos' + posCls + '">' + pos + '</span>' +
        '<span class="foty-rank-title">' + escapeHtml(r.bout.fighterA) + ' vs ' + escapeHtml(r.bout.fighterB) + '</span>' +
        '<span class="foty-rank-pts">' + r.points + '점</span>' +
        '</div>' +
        '<div class="foty-rank-bar-bg"><div class="foty-rank-bar-fill" style="width:' + pct + '%;"></div></div>' +
        '<div class="foty-rank-breakdown">1위 ' + r.first + '표 · 2위 ' + r.second + '표 · 3위 ' + r.third + '표 · ' + escapeHtml(r.bout.event) + '</div>' +
        '</div>';
    }).join("") : '<div style="padding:22px 12px;text-align:center;color:#64748b;font-size:0.82rem;">아직 제출된 투표가 없습니다. 첫 1·2·3위 투표를 남겨보세요.</div>';

    var votersHtml = state.votes.length ? state.votes.map(function(v) {
      return '<span class="foty-voter-chip">✓ ' + escapeHtml(v.nickname) + '</span>';
    }).join("") : '<span style="font-size:0.76rem;color:#94a3b8;">참여자 없음</span>';

    var individualHtml = "";
    if (state.showIndividual && state.votes.length) {
      individualHtml = '<div class="foty-ballot-detail">' + state.votes.map(function(v) {
        var b1 = getBoutById(v.first_bout_id);
        var b2 = getBoutById(v.second_bout_id);
        var b3 = getBoutById(v.third_bout_id);
        return '<div class="foty-ballot-row"><strong>' + escapeHtml(v.nickname) + '</strong><br>' +
          '🥇 ' + escapeHtml(b1 ? (b1.fighterA + ' vs ' + b1.fighterB) : v.first_bout_id) + '<br>' +
          '🥈 ' + escapeHtml(b2 ? (b2.fighterA + ' vs ' + b2.fighterB) : v.second_bout_id) + '<br>' +
          '🥉 ' + escapeHtml(b3 ? (b3.fighterA + ' vs ' + b3.fighterB) : v.third_bout_id) +
          '</div>';
      }).join("") + '</div>';
    }

    rootEl.innerHTML =
      '<div class="foty-wrap">' +
        '<div class="card">' +
          '<div class="card-head">' +
            '<div><h2>2026 올해의 경기(FOTY) 투표</h2><p>검증된 2026년 실제 명승부 ' + FOTY_2026_BOUTS.length + '선 · 1위(3점) · 2위(2점) · 3위(1점) 순위 투표</p></div>' +
            '<span class="badge indigo">PIN 유저 전용 투표</span>' +
          '</div>' +
          bannerHtml +
          '<div class="foty-kpi-grid" style="margin-top:12px;">' +
            '<div class="foty-kpi"><div class="foty-kpi-label">내 투표 상태</div><div class="foty-kpi-val">' + escapeHtml(myStatusTitle) + '</div><div class="foty-kpi-sub">' + escapeHtml(myStatusSub) + '</div></div>' +
            '<div class="foty-kpi"><div class="foty-kpi-label">투표 참여 인원</div><div class="foty-kpi-val">' + state.votes.length + ' / ' + state.totalMembers + '명</div><div class="foty-kpi-sub">BNBC 10인 PIN 멤버 기준</div></div>' +
            '<div class="foty-kpi"><div class="foty-kpi-label">현재 1위 경기</div><div class="foty-kpi-val">' + escapeHtml(leaderTitle) + '</div><div class="foty-kpi-sub">' + escapeHtml(leaderSub) + '</div></div>' +
          '</div>' +
          '<div class="foty-ballot-box" style="margin-top:14px;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
              '<strong style="font-size:0.9rem;color:#0f172a;">내 투표지 (1·2·3위 중복 선택 불가)</strong>' +
              '<span style="font-size:0.74rem;color:#475569;">제출 후에도 언제든 수정 저장 가능</span>' +
            '</div>' +
            '<div class="foty-ballot-grid">' + slotsHtml + '</div>' +
            '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">' +
              '<button type="button" class="action-btn emerald" data-foty-act="submit"' + (!session || state.submitting ? ' disabled' : '') + '>' + (myVote ? '투표 수정 저장' : '투표 제출하기') + '</button>' +
              '<button type="button" class="action-btn amber" data-foty-act="reset">선택 초기화</button>' +
              (state.submitMsg ? '<span style="font-size:0.8rem;font-weight:700;color:' + (state.submitOk ? '#047857' : '#dc2626') + ';">' + escapeHtml(state.submitMsg) + '</span>' : '') +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="foty-main-grid">' +
          '<div class="card">' +
            '<div class="card-head"><div><h2>후보 경기 목록 (' + filtered.length + ' / ' + FOTY_2026_BOUTS.length + ')</h2><p>출처: Sherdog · UFC.com · PFL · Forbes · Verdict MMA · UFCalendar · Wikipedia (Tapology 직접 검색은 인덱싱 제한으로 미반환)</p></div></div>' +
            '<div class="foty-toolbar">' +
              '<div class="foty-filter-row">' + chipsHtml + '</div>' +
              '<input type="search" class="foty-search" id="foty-2026-search" value="' + escapeHtml(state.search) + '" placeholder="선수명·대회명 검색">' +
            '</div>' +
            '<div class="foty-card-list">' + cardsHtml + '</div>' +
          '</div>' +
          '<div class="card foty-standings-card">' +
            '<div class="card-head"><div><h2>실시간 집계 순위</h2><p>1위 3점 · 2위 2점 · 3위 1점 합산</p></div><button type="button" class="seg-btn" data-foty-act="refresh">새로고침</button></div>' +
            standingsHtml +
            '<div style="margin-top:12px;padding-top:10px;border-top:1px solid #e5e8eb;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">' +
                '<strong style="font-size:0.8rem;color:#334155;">투표 완료 멤버 (' + state.votes.length + '명)</strong>' +
                '<button type="button" class="seg-btn" data-foty-act="toggle-ind">' + (state.showIndividual ? '개별 픽 숨기기' : '개별 픽 보기') + '</button>' +
              '</div>' +
              '<div class="foty-voter-chips">' + votersHtml + '</div>' +
              individualHtml +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    var searchEl = document.getElementById("foty-2026-search");
    if (searchEl) {
      searchEl.addEventListener("input", function() {
        state.search = searchEl.value || "";
        var pos = searchEl.selectionStart;
        render();
        var next = document.getElementById("foty-2026-search");
        if (next) {
          next.focus();
          try { next.setSelectionRange(pos, pos); } catch (e) {}
        }
      });
    }
  }

  function bindDelegated() {
    if (root.__bnbcFoty2026Bound) return;
    root.__bnbcFoty2026Bound = true;
    document.addEventListener("click", function(ev) {
      var t = ev && ev.target;
      if (!t || !t.closest) return;
      var rootEl = document.getElementById(state.containerId);
      if (!rootEl || !rootEl.contains(t)) return;

      var fBtn = t.closest("[data-foty-filter]");
      if (fBtn) {
        state.filter = fBtn.getAttribute("data-foty-filter") || "전체";
        render();
        return;
      }
      var pBtn = t.closest("[data-foty-pick]");
      if (pBtn) {
        assignRank(pBtn.getAttribute("data-foty-pick"), pBtn.getAttribute("data-foty-rank"));
        return;
      }
      var cBtn = t.closest("[data-foty-clear]");
      if (cBtn) {
        clearSlot(Number(cBtn.getAttribute("data-foty-clear")));
        return;
      }
      var aBtn = t.closest("[data-foty-act]");
      if (aBtn) {
        var act = aBtn.getAttribute("data-foty-act");
        if (act === "submit") submitVote();
        else if (act === "reset") { state.ballot = { 1: "", 2: "", 3: "" }; state.submitMsg = ""; render(); }
        else if (act === "refresh") fetchVotes();
        else if (act === "toggle-ind") { state.showIndividual = !state.showIndividual; render(); }
        else if (act === "login" && root.BNBC_AUTH && typeof root.BNBC_AUTH.openLoginModal === "function") {
          root.BNBC_AUTH.openLoginModal();
        }
      }
    });
    if (typeof root.addEventListener === "function") {
      root.addEventListener("bnbc:auth-changed", function() {
        var sess = getAuthSession();
        var mine = findMyVote(sess);
        if (mine) {
          state.ballot = { 1: mine.first_bout_id, 2: mine.second_bout_id, 3: mine.third_bout_id };
        }
        if (state.mounted) render();
      });
    }
  }

  function mount(containerId) {
    if (containerId) state.containerId = containerId;
    state.mounted = true;
    bindDelegated();
    render();
    fetchVotes();
  }

  root.BNBCFoty2026 = {
    BOUTS: FOTY_2026_BOUTS,
    validateFotyBallot2026: validateFotyBallot2026,
    scoreFotyVotes2026: scoreFotyVotes2026,
    filterBouts: filterBouts,
    assignRank: assignRank,
    submitVote: submitVote,
    fetchVotes: fetchVotes,
    mount: mount,
    render: render
  };
})(typeof window !== "undefined" ? window : globalThis);
