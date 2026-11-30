// portal-prototype/app.js
(function () {
    const DATA = window.PORTAL_MOCK;
    let homeFilter = "live";
    let currentTourney = DATA.tournaments[0];
    let currentEvent = "singles";
    let currentRound = "8강";
    let regMode = "individual";
    let activeQrMatch = null;
    let teamOrderRevealed = false;
    let submittedTeamAOrder = null;

    // localStorage 기반 ⭐ 즐겨찾기 (로그인 없이 내 이름 고정)
    const PIN_KEY = "pingpong_proto_pinned_player";
    let pinnedPlayerName = localStorage.getItem(PIN_KEY) || "박만영";

    function showToast(msg) {
        const el = document.getElementById("toast");
        el.textContent = msg;
        el.classList.add("show");
        clearTimeout(showToast._t);
        showToast._t = setTimeout(() => el.classList.remove("show"), 2600);
    }

    function setActiveView(viewId) {
        document.querySelectorAll(".view-section").forEach(s => s.classList.remove("active"));
        const target = document.getElementById(`view-${viewId}`);
        if (target) target.classList.add("active");
        window.scrollTo({ top: 0, behavior: "instant" });
    }

    window.switchNav = function (nav) {
        document.querySelectorAll(".nav-item").forEach(b => {
            b.classList.toggle("active", b.dataset.nav === nav);
        });
        if (nav === "home") {
            setActiveView("home");
            renderPinnedBanner();
            renderTournamentList();
        } else if (nav === "search") {
            setActiveView("search");
            const input = document.getElementById("globalSearch");
            renderSearchResults(input.value.trim());
            input.focus();
        } else if (nav === "my") {
            setActiveView("my");
            renderMySection();
        } else if (nav === "register") {
            setActiveView("register");
            renderRegForm();
        }
    };

    window.goHome = function () {
        document.getElementById("globalSearch").value = "";
        document.getElementById("searchClearBtn").classList.remove("show");
        switchNav("home");
    };

    // ---------------------------------------------------------
    // 1. Pinned "내 경기" Quick Banner
    // ---------------------------------------------------------
    function renderPinnedBanner() {
        const host = document.getElementById("pinned-container");
        const p = DATA.players.find(x => x.name === pinnedPlayerName);
        if (!p) {
            host.innerHTML = "";
            return;
        }
        const statusLabel = p.liveStatus === "calling"
            ? `🔔 지금 ${p.tableNo}번 테이블 호출 중!`
            : (p.liveStatus === "playing" ? `🏓 ${p.tableNo}번 테이블 경기 중` : `⏳ ${p.waitInfo}`);

        host.innerHTML = `
            <div class="pinned-card">
                <div class="pinned-top">
                    <span class="pinned-tag"><span class="pulse-dot"></span> ⭐ 내 경기 고정 · ${p.name} (${p.club} ${p.grade})</span>
                    <span style="font-size:12px; opacity:0.85; font-weight:700;">유성구청장배 LIVE</span>
                </div>
                <div class="pinned-main">${statusLabel}</div>
                <div class="pinned-sub">${p.currentEvent} · ${p.nextMatch} (${p.handicap})</div>
                <div class="pinned-actions">
                    <button type="button" class="btn-white" onclick="openTournament('yuseong-15', 'singles')">대진표 바로가기</button>
                    <button type="button" class="btn-ghost-white" onclick="quickSearch('${p.club}')">🏢 ${p.club} 동료 현황</button>
                </div>
            </div>
        `;
    }

    // ---------------------------------------------------------
    // 2. Home Tournament Portal List
    // ---------------------------------------------------------
    window.setHomeFilter = function (f) {
        homeFilter = f;
        document.querySelectorAll("#view-home .seg-btn").forEach(b => {
            b.classList.toggle("active", b.dataset.filter === f);
        });
        renderTournamentList();
    };

    function renderTournamentList() {
        const host = document.getElementById("tournament-list");
        const list = DATA.tournaments.filter(t => t.status === homeFilter);

        host.innerHTML = list.map(t => {
            let statusBadge = "";
            let extraHtml = "";
            if (t.status === "live") {
                statusBadge = `<span class="badge badge-live"><span class="pulse-dot"></span> LIVE 진행 중</span>`;
                extraHtml = `
                    <div class="progress-bar"><div class="progress-fill" style="width:${t.progressPct}%"></div></div>
                    <div class="t-footer">
                        <span>${t.progressLabel}</span>
                        <span style="color:#059669;">${t.tablesActive}/${t.tablesTotal}대 가동</span>
                    </div>
                `;
            } else if (t.status === "open") {
                statusBadge = `<span class="badge badge-open">🗓️ 참가 접수 중 · ${t.deadline}</span>`;
                const pct = Math.round((t.participants / t.maxParticipants) * 100);
                extraHtml = `
                    <div class="progress-bar"><div class="progress-fill" style="width:${pct}%; background:#2563eb;"></div></div>
                    <div class="t-footer">
                        <span>접수 현황: ${t.participants} / ${t.maxParticipants}명</span>
                        <span style="color:#2563eb;">신청하기 →</span>
                    </div>
                `;
            } else {
                statusBadge = `<span class="badge badge-done">📚 종료 · 기록 보관</span>`;
                const s = t.summary || {};
                extraHtml = `
                    <div style="background:#f8fafc; border-radius:10px; padding:10px 12px; font-size:13px; font-weight:700; color:#334155;">
                        🏆 우승: ${s.upperWinner || "-"} &nbsp;|&nbsp; 🥈 준우승: ${s.upperRunnerUp || "-"}
                        ${s.teamWinner ? `<br/>🛡️ 단체전 우승: ${s.teamWinner}` : ""}
                    </div>
                `;
            }

            const clickFn = t.status === "open"
                ? `switchNav('register')`
                : `openTournament('${t.id}', 'singles')`;

            return `
                <article class="t-card" onclick="${clickFn}">
                    <div class="t-badges">
                        ${statusBadge}
                        <span class="badge badge-cat">${t.category}</span>
                    </div>
                    <h3 class="t-title">${t.title}</h3>
                    <div class="t-meta">
                        <span>📅 ${t.date}</span>
                        <span>📍 ${t.location}</span>
                        <span>👥 ${t.participants}명</span>
                    </div>
                    ${extraHtml}
                </article>
            `;
        }).join("");
    }

    // ---------------------------------------------------------
    // 3. Global Search (Player / Club / Tournament)
    // ---------------------------------------------------------
    const searchInput = document.getElementById("globalSearch");
    const clearBtn = document.getElementById("searchClearBtn");

    searchInput.addEventListener("input", () => {
        const q = searchInput.value.trim();
        clearBtn.classList.toggle("show", q.length > 0);
        if (q.length > 0) {
            document.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", b.dataset.nav === "search"));
            setActiveView("search");
            renderSearchResults(q);
        } else {
            goHome();
        }
    });

    window.quickSearch = function (keyword) {
        searchInput.value = keyword;
        clearBtn.classList.add("show");
        document.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", b.dataset.nav === "search"));
        setActiveView("search");
        renderSearchResults(keyword);
    };

    window.clearSearch = function () {
        searchInput.value = "";
        clearBtn.classList.remove("show");
        goHome();
    };

    window.togglePinPlayer = function (name) {
        pinnedPlayerName = name;
        localStorage.setItem(PIN_KEY, name);
        showToast(`⭐ [${name}] 선수를 내 경기 홈 상단에 고정했습니다!`);
        renderPinnedBanner();
        const q = searchInput.value.trim();
        if (document.getElementById("view-search").classList.contains("active")) {
            renderSearchResults(q);
        }
        if (document.getElementById("view-my").classList.contains("active")) {
            renderMySection();
        }
    };

    function renderPlayerCard(p) {
        const isPinned = p.name === pinnedPlayerName;
        const statusText = {
            calling: `🔔 호출 중 · ${p.tableNo}번 테이블로 즉시 입장`,
            playing: `🏓 경기 중 · ${p.tableNo}번 테이블`,
            waiting: `⏳ 대기 중 · ${p.waitInfo}`,
            eliminated: `✅ 경기 종료 · ${p.waitInfo}`
        }[p.liveStatus] || p.waitInfo;

        return `
            <div class="player-card">
                <div class="pc-top">
                    <div>
                        <div style="font-size:18px; font-weight:900;">${p.name} <span style="font-size:13px; color:#2563eb;">${p.grade}</span></div>
                        <div style="font-size:13px; color:#64748b; font-weight:700;">🏢 ${p.club} · ${p.groupRecord}</div>
                    </div>
                    <button type="button" class="star-btn ${isPinned ? "pinned" : ""}" onclick="togglePinPlayer('${p.name}')">
                        ${isPinned ? "⭐ 고정됨" : "☆ 내 경기 고정"}
                    </button>
                </div>
                <div class="status-banner ${p.liveStatus}">${statusText}</div>
                <div style="font-size:14px; font-weight:800; color:#0f172a;">${p.currentEvent}</div>
                <div style="font-size:13.5px; color:#334155; font-weight:600; margin-top:2px;">${p.nextMatch} (${p.handicap})</div>
                <ul class="entry-list">
                    ${p.entries.map(e => `<li>${e}</li>`).join("")}
                </ul>
                <div style="margin-top:12px; padding-top:10px; border-top:1px solid #f1f5f9; display:flex; justify-content:space-between; align-items:center; font-size:12.5px; color:#64748b; font-weight:700;">
                    <span>📊 역대 ${p.career.tourneys}대회 · 승률 ${p.career.winRate} · 우승 ${p.career.titles}회</span>
                    <button type="button" class="btn-qr" style="padding:5px 10px; font-size:12px;" onclick="openTournament('yuseong-15', 'singles')">대진 보기</button>
                </div>
            </div>
        `;
    }

    function renderSearchResults(q) {
        const titleEl = document.getElementById("search-title");
        const host = document.getElementById("search-results");

        if (!q) {
            titleEl.textContent = "🔍 선수·소속·대회 통합 검색";
            host.innerHTML = `
                <div class="t-card" style="cursor:default;">
                    <div style="font-weight:800; margin-bottom:8px;">💡 이렇게 검색해 보세요</div>
                    <div style="font-size:14px; color:#475569; line-height:1.7;">
                        • <strong>내 이름</strong>을 입력하면 현재 <strong>탁구대 번호·대기 순서·핸디·역대 전적</strong>이 바로 뜹니다.<br/>
                        • <strong>동호회 이름(예: 대덕밸리)</strong>을 입력하면 우리 클럽 전원의 <strong>생존 현황</strong>을 한눈에 볼 수 있습니다.
                    </div>
                </div>
            `;
            return;
        }

        titleEl.textContent = `🔍 "${q}" 검색 결과`;
        const ql = q.toLowerCase();

        const matchedPlayers = DATA.players.filter(p =>
            p.name.toLowerCase().includes(ql) || p.club.toLowerCase().includes(ql)
        );
        const matchedTourneys = DATA.tournaments.filter(t =>
            t.title.toLowerCase().includes(ql) || t.location.toLowerCase().includes(ql) || t.category.toLowerCase().includes(ql)
        );

        let html = "";

        // 소속(클럽) 단위 요약 배너 표시
        const clubMatches = DATA.players.filter(p => p.club.toLowerCase().includes(ql));
        if (clubMatches.length >= 2) {
            const alive = clubMatches.filter(p => p.liveStatus !== "eliminated").length;
            const playingNow = clubMatches.filter(p => p.liveStatus === "playing" || p.liveStatus === "calling").length;
            html += `
                <div style="background:#eff6ff; border:1.5px solid #93c5fd; border-radius:14px; padding:14px; margin-bottom:14px;">
                    <div style="font-size:16px; font-weight:900; color:#1e3a8a;">🏢 ${clubMatches[0].club} 소속 실시간 현황</div>
                    <div style="font-size:13.5px; font-weight:700; color:#1d4ed8; margin-top:4px;">
                        총 ${clubMatches.length}명 출전 · 현재 <strong>${alive}명 생존</strong> · 경기/호출 중 <strong>${playingNow}명</strong>
                    </div>
                </div>
            `;
        }

        if (matchedPlayers.length > 0) {
            html += `<div style="font-size:13px; font-weight:800; color:#64748b; margin-bottom:8px;">선수 현황 (${matchedPlayers.length}명)</div>`;
            html += matchedPlayers.map(renderPlayerCard).join("");
        }

        if (matchedTourneys.length > 0) {
            html += `<div style="font-size:13px; font-weight:800; color:#64748b; margin:14px 0 8px;">관련 대회 (${matchedTourneys.length}건)</div>`;
            html += matchedTourneys.map(t => `
                <div class="t-card" onclick="openTournament('${t.id}', 'singles')">
                    <div class="t-title" style="font-size:15.5px;">${t.title}</div>
                    <div class="t-meta" style="margin-bottom:0;"><span>📅 ${t.date}</span><span>📍 ${t.location}</span></div>
                </div>
            `).join("");
        }

        if (!html) {
            html = `<div class="t-card" style="text-align:center; color:#64748b; font-weight:700;">"${q}"에 해당하는 선수나 대회가 없습니다.</div>`;
        }
        host.innerHTML = html;
    }

    // ---------------------------------------------------------
    // 4. Tournament Detail View (Singles / Doubles / Team Order / Tables)
    // ---------------------------------------------------------
    window.openTournament = function (id, eventTab = "singles") {
        currentTourney = DATA.tournaments.find(t => t.id === id) || DATA.tournaments[0];
        document.getElementById("detail-title").textContent = currentTourney.title;
        document.getElementById("detail-sub").textContent = `📅 ${currentTourney.date} · 📍 ${currentTourney.location} · 👥 ${currentTourney.participants}명`;
        setActiveView("detail");
        setDetailEvent(eventTab);
    };

    window.setDetailEvent = function (ev) {
        currentEvent = ev;
        document.querySelectorAll("#event-tabs .pill-btn").forEach(b => {
            b.classList.toggle("active", b.dataset.ev === ev);
        });
        renderDetailBody();
    };

    window.setSinglesRound = function (round) {
        currentRound = round;
        renderDetailBody();
    };

    function renderDetailBody() {
        const host = document.getElementById("detail-body");

        if (currentEvent === "singles") {
            const rounds = Object.keys(DATA.singlesMatches);
            const matches = DATA.singlesMatches[currentRound] || [];
            host.innerHTML = `
                <div class="pill-row">
                    ${rounds.map(r => `
                        <button type="button" class="pill-btn ${r === currentRound ? "active" : ""}" style="padding:7px 13px; font-size:13px;" onclick="setSinglesRound('${r}')">${r}</button>
                    `).join("")}
                </div>
                ${matches.map(m => `
                    <div class="match-card ${m.status}">
                        <div class="mc-head">
                            <span>${m.group ? m.group + " · " : ""}${currentRound}</span>
                            ${m.table ? `<span class="table-pill">🏓 ${m.table}번 테이블</span>` : `<span style="color:#64748b;">테이블 배정 대기</span>`}
                        </div>
                        <div class="mc-body">
                            <div class="mc-player">
                                <span class="mc-name ${m.winner === 1 ? "winner" : ""}">${m.p1}</span>
                                <span class="mc-sub">${m.c1} ${m.g1}</span>
                            </div>
                            <div class="mc-score ${m.status}">${m.score}</div>
                            <div class="mc-player right">
                                <span class="mc-name ${m.winner === 2 ? "winner" : ""}">${m.p2}</span>
                                <span class="mc-sub">${m.c2} ${m.g2}</span>
                            </div>
                        </div>
                        <div class="mc-foot">
                            <span>⚖️ ${m.handicap}${m.setDetail ? ` · (${m.setDetail})` : ""}</span>
                            ${(m.status === "calling" || m.status === "playing")
                                ? `<button type="button" class="btn-qr" onclick="openQrModal('singles', '${m.id}')">📸 기록지 촬영 입력</button>`
                                : (m.proofImg
                                    ? `<button type="button" class="btn-qr" style="border-color:#059669; color:#059669; background:#ecfdf5;" onclick="openProofModal('singles', '${m.id}')">🖼️ 증빙 기록지</button>`
                                    : `<span>${m.status === "done" ? "✅ 확정 완료" : "⏳ 대기 중"}</span>`)
                            }
                        </div>
                    </div>
                `).join("")}
            `;
            return;
        }

        if (currentEvent === "doubles") {
            host.innerHTML = `
                <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:12px; padding:11px 13px; font-size:13px; font-weight:700; color:#1e40af; margin-bottom:12px;">
                    💡 복식은 두 선수의 부수를 합산(합부수)하여 <strong>핸디캡이 자동 계산·표기</strong>됩니다.
                </div>
                ${DATA.doublesMatches.map(m => `
                    <div class="match-card ${m.status}">
                        <div class="mc-head">
                            <span>👥 복식 ${m.round}</span>
                            <span class="table-pill">🏓 ${m.table}번 테이블</span>
                        </div>
                        <div class="mc-body">
                            <div class="mc-player">
                                <span class="mc-name ${m.winner === 1 ? "winner" : ""}">${m.t1}</span>
                                <span class="mc-sub">${m.c1} · ${m.sum1}</span>
                            </div>
                            <div class="mc-score ${m.status}">${m.score}</div>
                            <div class="mc-player right">
                                <span class="mc-name ${m.winner === 2 ? "winner" : ""}">${m.t2}</span>
                                <span class="mc-sub">${m.c2} · ${m.sum2}</span>
                            </div>
                        </div>
                        <div class="mc-foot">
                            <span>⚖️ ${m.handicap}${m.setDetail ? ` · (${m.setDetail})` : ""}</span>
                            ${(m.status === "calling" || m.status === "playing")
                                ? `<button type="button" class="btn-qr" onclick="openQrModal('doubles', '${m.id}')">📸 기록지 촬영 입력</button>`
                                : (m.proofImg
                                    ? `<button type="button" class="btn-qr" style="border-color:#059669; color:#059669; background:#ecfdf5;" onclick="openProofModal('doubles', '${m.id}')">🖼️ 증빙 기록지</button>`
                                    : `<span>✅ 확정 완료</span>`)
                            }
                        </div>
                    </div>
                `).join("")}
            `;
            return;
        }

        if (currentEvent === "team") {
            const tm = DATA.teamMatches[0];
            const tmDone = DATA.teamMatches[1];
            const opts = tm.teamA.roster.map(r => `<option value="${r.name} (${r.grade})">${r.name} (${r.grade})</option>`).join("");

            host.innerHTML = `
                <div class="order-box">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                        <span class="badge badge-call">🛡️ 단체전 8강 · 블라인드 전자 오더지 체험</span>
                        <span class="table-pill">🏓 ${tm.table}번 테이블</span>
                    </div>
                    <h3 style="margin:4px 0 4px; font-size:17px; font-weight:900;">${tm.teamA.name} vs ${tm.teamB.name}</h3>
                    <p style="margin:0 0 12px; font-size:13px; color:#475569; font-weight:600;">
                        방식: ${tm.format} · 상대팀(<strong>${tm.teamB.name}</strong>)은 이미 오더 제출 완료 🔒<br/>
                        우리 팀 오더를 제출하면 <strong>양 팀 오더가 동시에 공개</strong>됩니다!
                    </p>

                    <div class="order-row">
                        <label class="order-label">1경기 (단식) 출전 선수</label>
                        <select id="ord-m1" class="form-select">${opts}</select>
                    </div>
                    <div class="order-row">
                        <label class="order-label">2경기 (복식) 페어 2명 선택</label>
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                            <select id="ord-m2a" class="form-select">${opts}</select>
                            <select id="ord-m2b" class="form-select">${opts}</select>
                        </div>
                    </div>
                    <div class="order-row">
                        <label class="order-label">3경기 (단식) 출전 선수</label>
                        <select id="ord-m3" class="form-select">${opts}</select>
                    </div>

                    <button type="button" class="btn-primary" onclick="submitBlindOrder()">🔒 블라인드 오더 제출 & 동시 공개</button>

                    ${teamOrderRevealed && submittedTeamAOrder ? `
                        <div class="reveal-card">
                            <div style="font-size:14.5px; font-weight:900; color:#065f46; margin-bottom:8px;">🔓 양 팀 오더 동시 공개 완료! (19번 테이블 경기 시작)</div>
                            <div style="font-size:13.5px; font-weight:700; line-height:1.8; color:#0f172a;">
                                <strong>1단식:</strong> ${submittedTeamAOrder.m1} <span style="color:#64748b;">vs</span> ${tm.teamB.order.m1}<br/>
                                <strong>2복식:</strong> ${submittedTeamAOrder.m2} <span style="color:#64748b;">vs</span> ${tm.teamB.order.m2}<br/>
                                <strong>3단식:</strong> ${submittedTeamAOrder.m3} <span style="color:#64748b;">vs</span> ${tm.teamB.order.m3}
                            </div>
                        </div>
                    ` : ""}
                </div>

                <div class="match-card">
                    <div class="mc-head">
                        <span>🛡️ 단체전 ${tmDone.round} · 종료</span>
                        <span class="table-pill">🏓 ${tmDone.table}번 테이블</span>
                    </div>
                    <div class="mc-body" style="margin-bottom:10px;">
                        <div class="mc-player"><span class="mc-name winner">${tmDone.teamAName}</span></div>
                        <div class="mc-score">${tmDone.score}</div>
                        <div class="mc-player right"><span class="mc-name">${tmDone.teamBName}</span></div>
                    </div>
                    <div style="background:#f8fafc; border-radius:10px; padding:10px; font-size:12.5px; font-weight:700; color:#334155; line-height:1.6;">
                        ${tmDone.details.join("<br/>")}
                    </div>
                </div>
            `;

            // 기본 선택값을 겹치지 않게 세팅
            const s1 = document.getElementById("ord-m1");
            const s2a = document.getElementById("ord-m2a");
            const s2b = document.getElementById("ord-m2b");
            const s3 = document.getElementById("ord-m3");
            if (s1 && s2a && s2b && s3) {
                s1.selectedIndex = 0;
                s2a.selectedIndex = 1;
                s2b.selectedIndex = 3;
                s3.selectedIndex = 2;
            }
            return;
        }

        if (currentEvent === "tables") {
            host.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                    <span style="font-size:13px; font-weight:800; color:#475569;">🟡 호출 3 · 🟢 경기 중 18 · ⚪ 빈 테이블 3</span>
                    <button type="button" class="tv-btn" onclick="openTvModal()">📺 TV 전광판</button>
                </div>
                <div class="tables-grid">
                    ${DATA.tables.map(t => `
                        <div class="tbl-cell ${t.status}">
                            <div class="tbl-no">
                                <span>${t.no}번</span>
                                <span style="font-size:11.5px; color:#64748b;">${t.elapsed}</span>
                            </div>
                            <div class="tbl-desc">${t.match}</div>
                        </div>
                    `).join("")}
                </div>
            `;
        }
    }

    window.submitBlindOrder = function () {
        const m1 = document.getElementById("ord-m1").value;
        const m2a = document.getElementById("ord-m2a").value;
        const m2b = document.getElementById("ord-m2b").value;
        const m3 = document.getElementById("ord-m3").value;

        if (m2a === m2b) {
            showToast("⚠️ 복식 페어는 서로 다른 2명의 선수를 선택해야 합니다!");
            return;
        }
        if (m1 === m3) {
            showToast("⚠️ 단식 1경기와 3경기는 동일 선수가 중복 출전할 수 없습니다!");
            return;
        }

        submittedTeamAOrder = { m1, m2: `${m2a} · ${m2b}`, m3 };
        teamOrderRevealed = true;
        showToast("🔓 블라인드 오더 검증 완료! 양 팀 오더가 동시 공개되었습니다.");
        renderDetailBody();
    };

    // ---------------------------------------------------------
    // 5. 📸 종이 기록지 사진 촬영 → AI 자동 파싱 모달 (Paper-to-Live)
    // ---------------------------------------------------------
    let pendingParsedData = null;

    function generateSampleScoresheetDataUrl(p1, p2, tableNo) {
        const c = document.createElement("canvas");
        c.width = 760;
        c.height = 460;
        const ctx = c.getContext("2d");

        // Paper background
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 4;
        ctx.strokeRect(12, 12, c.width - 24, c.height - 24);

        // Header
        ctx.fillStyle = "#0f172a";
        ctx.font = "bold 22px sans-serif";
        ctx.fillText(`유성구청장배 공식 기록지 · ${tableNo}번 테이블`, 28, 50);
        ctx.font = "bold 14px monospace";
        ctx.fillStyle = "#475569";
        ctx.fillText(`QR-ID: YS15-T${tableNo}  [AI 자동식별용]`, 28, 74);

        // Mock QR box top right
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 2;
        ctx.strokeRect(650, 24, 80, 80);
        ctx.fillStyle = "#0f172a";
        for (let r = 0; r < 6; r++) {
            for (let col = 0; col < 6; col++) {
                if ((r + col) % 2 === 0 || (r < 2 && col < 2)) {
                    ctx.fillRect(658 + col * 11, 32 + r * 11, 9, 9);
                }
            }
        }

        // Table grid
        const x0 = 28, y0 = 115, rowH = 68;
        const cols = [170, 92, 92, 92, 92, 92, 74];
        const headers = ["선수명", "1세트", "2세트", "3세트", "4세트", "5세트", "최종"];
        const rowA = [p1, "11", "9", "11", "11", "-", "3"];
        const rowB = [p2, "8", "11", "6", "7", "-", "1"];

        let cx = x0;
        ctx.lineWidth = 2;
        headers.forEach((h, i) => {
            ctx.fillStyle = "#f1f5f9";
            ctx.fillRect(cx, y0, cols[i], 40);
            ctx.strokeRect(cx, y0, cols[i], 40);
            ctx.fillStyle = "#0f172a";
            ctx.font = "bold 16px sans-serif";
            ctx.fillText(h, cx + 16, y0 + 26);
            cx += cols[i];
        });

        [rowA, rowB].forEach((row, rIdx) => {
            cx = x0;
            const ry = y0 + 40 + rIdx * rowH;
            row.forEach((val, i) => {
                ctx.fillStyle = i === 6 ? "#eff6ff" : "#ffffff";
                ctx.fillRect(cx, ry, cols[i], rowH);
                ctx.strokeRect(cx, ry, cols[i], rowH);
                if (i === 0) {
                    ctx.fillStyle = "#0f172a";
                    ctx.font = "bold 20px sans-serif";
                    ctx.fillText(val, cx + 14, ry + 42);
                } else {
                    ctx.fillStyle = "#1d4ed8";
                    ctx.font = "italic bold 30px cursive, sans-serif";
                    ctx.fillText(val, cx + 26, ry + 45);
                }
                cx += cols[i];
            });
        });

        // OMR check & Signatures
        ctx.fillStyle = "#0f172a";
        ctx.font = "bold 16px sans-serif";
        ctx.fillText("② OMR 최종 확인:  ● " + p1 + " 승 (3 : 1)", 28, 330);

        ctx.strokeRect(28, 354, 335, 76);
        ctx.strokeRect(385, 354, 345, 76);
        ctx.fillStyle = "#64748b";
        ctx.font = "bold 13px sans-serif";
        ctx.fillText(`승자(${p1}) 친필 서명`, 40, 374);
        ctx.fillText(`패자(${p2}) 친필 서명`, 397, 374);

        ctx.fillStyle = "#1d4ed8";
        ctx.font = "italic bold 28px cursive, sans-serif";
        ctx.fillText(p1, 130, 412);
        ctx.fillText(p2, 495, 412);

        return c.toDataURL("image/jpeg", 0.9);
    }

    window.openQrModal = function (type, matchId) {
        let m = null;
        if (type === "singles") {
            Object.values(DATA.singlesMatches).forEach(arr => {
                const found = arr.find(x => x.id === matchId);
                if (found) m = { type, ref: found, p1: found.p1, p2: found.p2, table: found.table, handicap: found.handicap };
            });
        } else {
            const found = DATA.doublesMatches.find(x => x.id === matchId);
            if (found) m = { type, ref: found, p1: found.t1, p2: found.t2, table: found.table, handicap: found.handicap };
        }
        if (!m) return;
        activeQrMatch = m;
        pendingParsedData = null;

        document.getElementById("qr-match-title").textContent = `${m.p1} vs ${m.p2}`;
        document.getElementById("qr-match-sub").textContent = `🏓 ${m.table}번 테이블 · ⚖️ ${m.handicap}`;

        document.getElementById("photo-upload-step").style.display = "block";
        document.getElementById("photo-parse-result").style.display = "none";
        document.getElementById("photo-parse-result").innerHTML = "";
        const fileInp = document.getElementById("scoresheetFileInput");
        if (fileInp) fileInp.value = "";

        document.getElementById("qrModal").classList.add("open");
    };

    function runAiParseFlow(imgDataUrl) {
        if (!activeQrMatch) return;
        const step1 = document.getElementById("photo-upload-step");
        const resBox = document.getElementById("photo-parse-result");
        step1.style.display = "none";
        resBox.style.display = "block";

        resBox.innerHTML = `
            <div style="text-align:center; padding:18px 10px;">
                <img src="${imgDataUrl}" style="width:100%; max-height:180px; object-fit:contain; border-radius:10px; border:1.5px solid #cbd5e1; margin-bottom:12px;" />
                <div style="font-size:15px; font-weight:900; color:#1d4ed8;">🤖 Vision AI 기록지 분석 중…</div>
                <div style="font-size:12.5px; color:#64748b; font-weight:700; margin-top:4px;">QR 식별 · 손글씨 세트점수 판독 · OMR 교차검증 진행 중</div>
            </div>
        `;

        setTimeout(() => {
            if (!activeQrMatch) return;
            const m = activeQrMatch;
            pendingParsedData = {
                imgUrl: imgDataUrl,
                score: "3 - 1",
                winner: 1,
                setDetail: "11-8, 9-11, 11-6, 11-7"
            };

            resBox.innerHTML = `
                <img src="${imgDataUrl}" style="width:100%; max-height:175px; object-fit:contain; border-radius:10px; border:2px solid #059669; margin-bottom:10px; background:#f8fafc;" />
                <div style="background:#ecfdf5; border:1.5px solid #34d399; border-radius:12px; padding:12px; margin-bottom:12px;">
                    <div style="font-size:13px; font-weight:900; color:#065f46; margin-bottom:6px;">✅ AI 파싱 & 교차 검증 100% 일치!</div>
                    <div style="font-size:12.5px; font-weight:700; color:#0f172a; line-height:1.65;">
                        • <strong>QR 매치 식별:</strong> ${m.table}번 테이블 (${m.p1} vs ${m.p2})<br/>
                        • <strong>세트별 점수:</strong> 11-8, 9-11, 11-6, 11-7<br/>
                        • <strong>최종 스코어:</strong> <span style="color:#1d4ed8; font-size:15px; font-weight:900;">${m.p1} 승 (3 - 1)</span> (OMR 일치)<br/>
                        • <strong>친필 서명 확인:</strong> 승자(${m.p1}) ✅ · 패자(${m.p2}) ✅
                    </div>
                </div>
                <button type="button" class="btn-primary" style="background:#059669; margin-bottom:8px;" onclick="confirmParsedScore()">✅ 맞습니다 · 결과 확정 (증빙 사진 영구 첨부)</button>
                <button type="button" class="back-btn" style="width:100%;" onclick="resetPhotoStep()">📷 다시 촬영하기</button>
            `;
        }, 700);
    }

    window.handleScoresheetPhoto = function (input) {
        const file = input.files && input.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (e) => runAiParseFlow(e.target.result);
        reader.readAsDataURL(file);
    };

    window.runSamplePhotoParse = function () {
        if (!activeQrMatch) return;
        const imgUrl = generateSampleScoresheetDataUrl(activeQrMatch.p1, activeQrMatch.p2, activeQrMatch.table);
        runAiParseFlow(imgUrl);
    };

    window.resetPhotoStep = function () {
        document.getElementById("photo-upload-step").style.display = "block";
        document.getElementById("photo-parse-result").style.display = "none";
    };

    window.confirmParsedScore = function () {
        if (!activeQrMatch || !pendingParsedData) return;
        const tableNo = activeQrMatch.table;
        const finalScore = pendingParsedData.score;
        activeQrMatch.ref.score = finalScore;
        activeQrMatch.ref.winner = pendingParsedData.winner;
        activeQrMatch.ref.setDetail = pendingParsedData.setDetail;
        activeQrMatch.ref.proofImg = pendingParsedData.imgUrl;
        activeQrMatch.ref.status = "done";
        closeQrModal();
        showToast(`✅ ${tableNo}번 테이블 결과(${finalScore}) 및 증빙 사진이 저장되었습니다!`);
        renderDetailBody();
    };

    window.closeQrModal = function () {
        document.getElementById("qrModal").classList.remove("open");
        activeQrMatch = null;
        pendingParsedData = null;
    };

    window.openProofModal = function (type, matchId) {
        let m = null;
        if (type === "singles") {
            Object.values(DATA.singlesMatches).forEach(arr => {
                const found = arr.find(x => x.id === matchId);
                if (found) m = { p1: found.p1, p2: found.p2, score: found.score, setDetail: found.setDetail, table: found.table, proofImg: found.proofImg };
            });
        } else {
            const found = DATA.doublesMatches.find(x => x.id === matchId);
            if (found) m = { p1: found.t1, p2: found.t2, score: found.score, setDetail: found.setDetail, table: found.table, proofImg: found.proofImg };
        }
        if (!m || !m.proofImg) return;

        document.getElementById("proof-modal-body").innerHTML = `
            <div style="font-size:16px; font-weight:900; margin-bottom:4px;">${m.p1} vs ${m.p2} (${m.score})</div>
            <div style="font-size:13px; color:#475569; font-weight:700; margin-bottom:10px;">🏓 ${m.table}번 테이블 · 세트 상세: ${m.setDetail || "-"}</div>
            <img src="${m.proofImg}" style="width:100%; border-radius:10px; border:1.5px solid #cbd5e1;" />
            <p style="margin:8px 0 0; font-size:12px; color:#64748b;">※ 종이 원본 기록지는 대회 본부석에 별도 보관되며, 본 증빙 사진은 이의제기 확인용으로 영구 저장됩니다.</p>
        `;
        document.getElementById("proofModal").classList.add("open");
    };

    window.closeProofModal = function () {
        document.getElementById("proofModal").classList.remove("open");
    };

    // ---------------------------------------------------------
    // 6. TV Scoreboard Modal
    // ---------------------------------------------------------
    window.openTvModal = function () {
        const calling = DATA.tables.filter(t => t.status === "calling");
        const playing = DATA.tables.filter(t => t.status === "playing").slice(0, 6);
        document.getElementById("tv-board-body").innerHTML = `
            <div style="font-size:15px; font-weight:900; color:#fbbf24; margin-bottom:10px;">🔔 지금 입장 호출 중인 테이블 (${calling.length}곳)</div>
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:12px; margin-bottom:20px;">
                ${calling.map(t => `
                    <div style="background:#78350f; border:2px solid #f59e0b; border-radius:14px; padding:16px;">
                        <div style="font-size:24px; font-weight:900; color:#fde68a;">${t.no}번 테이블</div>
                        <div style="font-size:16px; font-weight:800; margin-top:4px;">${t.match}</div>
                    </div>
                `).join("")}
            </div>
            <div style="font-size:15px; font-weight:900; color:#34d399; margin-bottom:10px;">🏓 주요 경기 진행 현황</div>
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:10px;">
                ${playing.map(t => `
                    <div style="background:#1e293b; border:1px solid #334155; border-radius:12px; padding:12px;">
                        <div style="font-size:16px; font-weight:900; color:#38bdf8;">${t.no}번 테이블 <span style="font-size:12px; color:#94a3b8; float:right;">${t.elapsed}</span></div>
                        <div style="font-size:14px; font-weight:700; margin-top:4px; color:#e2e8f0;">${t.match}</div>
                    </div>
                `).join("")}
            </div>
        `;
        document.getElementById("tvModal").classList.add("open");
    };

    window.closeTvModal = function () {
        document.getElementById("tvModal").classList.remove("open");
    };

    // ---------------------------------------------------------
    // 7. My Section (내 경기 + 우리 클럽 모아보기)
    // ---------------------------------------------------------
    function renderMySection() {
        const host = document.getElementById("my-content");
        const me = DATA.players.find(x => x.name === pinnedPlayerName) || DATA.players[0];
        const clubPeers = DATA.players.filter(x => x.club === me.club && x.name !== me.name);

        host.innerHTML = `
            <div style="font-size:13px; font-weight:800; color:#64748b; margin-bottom:8px;">⭐ 고정된 내 경기</div>
            ${renderPlayerCard(me)}
            <div style="font-size:13px; font-weight:800; color:#64748b; margin:16px 0 8px;">🏢 같은 소속(${me.club}) 동료 현황 (${clubPeers.length}명)</div>
            ${clubPeers.map(renderPlayerCard).join("")}
        `;
    }

    // ---------------------------------------------------------
    // 8. Online Registration Form (개인 / 소속 일괄)
    // ---------------------------------------------------------
    window.setRegMode = function (mode) {
        regMode = mode;
        document.getElementById("reg-mode-ind").classList.toggle("active", mode === "individual");
        document.getElementById("reg-mode-club").classList.toggle("active", mode === "club");
        renderRegForm();
    };

    function renderRegForm() {
        const host = document.getElementById("reg-form-wrap");
        if (regMode === "individual") {
            host.innerHTML = `
                <div class="order-box" style="border-color:#cbd5e1;">
                    <div class="order-row">
                        <label class="order-label">참가 대회 선택</label>
                        <select class="form-select">
                            <option>2026 대전광역시장배 생활체육 탁구대회 (12/13)</option>
                            <option>제7회 충청권 탁구장 연합 오픈대회 (12/20)</option>
                        </select>
                    </div>
                    <div class="order-row">
                        <label class="order-label">참가 종목</label>
                        <select id="reg-event" class="form-select" onchange="updateRegSummary()">
                            <option value="singles">개인 단식 (25,000원)</option>
                            <option value="doubles">개인 복식 · 합부수 자동 계산 (40,000원)</option>
                            <option value="mixed">혼합 복식 · 합부수 자동 계산 (40,000원)</option>
                        </select>
                    </div>
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;" class="order-row">
                        <div>
                            <label class="order-label">선수 이름</label>
                            <input id="reg-name" class="form-input" placeholder="예: 박만영" value="박만영" oninput="updateRegSummary()" />
                        </div>
                        <div>
                            <label class="order-label">소속 (동호회/탁구장)</label>
                            <input id="reg-club" class="form-input" placeholder="예: 대덕밸리" value="대덕밸리" />
                        </div>
                    </div>
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;" class="order-row">
                        <div>
                            <label class="order-label">본인 부수 (하향 시 자동 경고)</label>
                            <select id="reg-g1" class="form-select" onchange="updateRegSummary()">
                                <option value="1">1부</option><option value="2">2부</option><option value="3">3부</option>
                                <option value="4">4부</option><option value="5">5부</option><option value="6">6부</option><option value="7">7부</option>
                            </select>
                        </div>
                        <div id="partner-grade-box" style="display:none;">
                            <label class="order-label">파트너 부수</label>
                            <select id="reg-g2" class="form-select" onchange="updateRegSummary()">
                                <option value="1">1부</option><option value="2">2부</option><option value="3" selected>3부</option>
                                <option value="4">4부</option><option value="5">5부</option><option value="6">6부</option><option value="7">7부</option>
                            </select>
                        </div>
                    </div>
                    <div id="reg-fraud-alert" style="display:none; background:#fef2f2; border:2px solid #ef4444; border-radius:12px; padding:12px; font-size:13px; font-weight:800; color:#991b1b; margin-bottom:12px; line-height:1.55;"></div>
                    <div id="reg-calc-box" style="background:#f8fafc; border-radius:10px; padding:12px; font-size:13.5px; font-weight:800; color:#1e3a8a; margin-bottom:14px;"></div>
                    <button type="button" id="btn-reg-submit" class="btn-primary" onclick="submitRegistration()">✅ 참가 신청 완료하기</button>
                </div>
            `;
            updateRegSummary();
        } else {
            host.innerHTML = `
                <div class="order-box" style="border-color:#cbd5e1;">
                    <div style="font-size:14.5px; font-weight:900; color:#1e3a8a; margin-bottom:8px;">🏢 소속 클럽 일괄 접수 (총무님 전용)</div>
                    <p style="margin:0 0 12px; font-size:13px; color:#475569; font-weight:600;">
                        평소 동호회 리그에 등록된 회원 DB에서 참가자만 체크하면 <strong>단식·복식·단체전 10~30명을 10초 만에 일괄 접수</strong>합니다.
                    </p>
                    <div style="display:flex; flex-direction:column; gap:8px; margin-bottom:14px;">
                        ${["박만영 (1부) · 단식+단체A", "유호성 (1부) · 단식+단체A", "박병재 (1부) · 단식+단체A", "서상국 (3부) · 단식+복식+단체A", "이영기 (3부) · 단식+혼복", "이영숙 (4부) · 단식+혼복"].map(txt => `
                            <label style="display:flex; align-items:center; gap:10px; padding:10px 12px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; font-weight:700; font-size:14px;">
                                <input type="checkbox" checked style="width:18px; height:18px;" /> ${txt}
                            </label>
                        `).join("")}
                    </div>
                    <div style="background:#eff6ff; border-radius:10px; padding:12px; font-size:13.5px; font-weight:800; color:#1e40af; margin-bottom:14px;">
                        선택 인원: 6명 · 예상 총 참가비: 210,000원 (계좌이체 시 입금자명 자동 대조 지원)
                    </div>
                    <button type="button" class="btn-primary" onclick="showToast('✅ 대덕밸리 클럽 6명 일괄 접수가 완료되었습니다!')">🏢 6명 일괄 참가 신청</button>
                </div>
            `;
        }
    }

    window.updateRegSummary = function () {
        const ev = document.getElementById("reg-event")?.value || "singles";
        const nm = (document.getElementById("reg-name")?.value || "").trim();
        const g1 = Number(document.getElementById("reg-g1")?.value || 1);
        const g2 = Number(document.getElementById("reg-g2")?.value || 3);
        const pBox = document.getElementById("partner-grade-box");
        const calc = document.getElementById("reg-calc-box");
        const alertBox = document.getElementById("reg-fraud-alert");
        const submitBtn = document.getElementById("btn-reg-submit");
        if (!calc) return;

        // 🛡️ 사기 부수(하향 출전) 실시간 자동 검증
        const known = DATA.players.find(p => p.name === nm);
        let isSandbagging = false;
        if (known && alertBox) {
            const officialGrade = parseInt(known.grade, 10);
            if (!isNaN(officialGrade) && g1 > officialGrade) {
                isSandbagging = true;
                alertBox.style.display = "block";
                alertBox.innerHTML = `
                    🚨 <strong>하향 부수(사기 부수) 자동 감지!</strong><br/>
                    [${known.name}] 선수는 공인 이력 <strong>${known.grade}</strong> (역대 ${known.career.tourneys}대회 · 우승 ${known.career.titles}회 · 승률 ${known.career.winRate})가 확인되었습니다.<br/>
                    <strong>${g1}부 하향 출전은 불가</strong>하며, 운영진 부수 심사 대상에 자동 등록됩니다.
                `;
            } else {
                alertBox.style.display = "none";
            }
        } else if (alertBox) {
            alertBox.style.display = "none";
        }

        if (submitBtn) {
            submitBtn.disabled = isSandbagging;
            submitBtn.style.background = isSandbagging ? "#94a3b8" : "";
            submitBtn.textContent = isSandbagging ? "⛔ 하향 부수 신청 불가 (부수 조정 필요)" : "✅ 참가 신청 완료하기";
        }

        if (ev === "singles") {
            if (pBox) pBox.style.display = "none";
            calc.innerHTML = `📌 출전 부문: <strong>${g1 <= 3 ? "상위부 (1~3부)" : "하위부 (4~7부)"}</strong> · 참가비 <strong>25,000원</strong>`;
        } else {
            if (pBox) pBox.style.display = "block";
            calc.innerHTML = `📌 자동 계산 합부수: <strong>합 ${g1 + g2}부 (${g1}부 + ${g2}부)</strong> · 참가비 <strong>40,000원</strong>`;
        }
    };

    window.submitRegistration = function () {
        const nm = document.getElementById("reg-name")?.value || "참가자";
        showToast(`✅ [${nm}] 참가 신청 접수 완료! 입금 확인 시 자동 확정됩니다.`);
    };

    // Init
    renderPinnedBanner();
    renderTournamentList();
})();
