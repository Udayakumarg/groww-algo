(() => {
    "use strict";

    /* ======================================================================
       1. CONSTANTS & DEFAULT DOMAIN MODEL (groww-algo Multi-Strategy Engine)
       ====================================================================== */
    const STORAGE_KEY = "groww_algo_admin_portal_v1";
    const SUPPORTED_INDICES = ["NIFTY", "BANKNIFTY", "FINNIFTY", "MIDCPNIFTY", "SENSEX"];
    const INDEX_LOT_HINTS = {
        NIFTY: 65,
        BANKNIFTY: 30,
        FINNIFTY: 65,
        MIDCPNIFTY: 120,
        SENSEX: 20,
    };

    const VIEW_META = {
        overview: {
            title: "Overview Dashboard",
            subtitle: "Multi-strategy Index Options control center (Asia/Kolkata IST)",
        },
        flags: {
            title: "Strategies & Feature Flags",
            subtitle: "Activate/deactivate strategies and control ORB safety guardrails",
        },
        config: {
            title: "System Configuration",
            subtitle: "Configure per-strategy lots, index, ORB windows, SL/TP, and runtime rules",
        },
        inspector: {
            title: "Audit Logs & JSON Inspector",
            subtitle: "Inspect, copy, export, or import config/strategies.json and review change history",
        },
    };

    const DEFAULT_STRATEGIES = [
        {
            id: "orb_nifty",
            strategy: "orb",
            enabled: false,
            index: "NIFTY",
            exchange: "NSE",
            product: "MIS",
            lots: 1,
            lot_size_override: null,
            strike_offset: 0,
            params: {
                window_minutes: 15,
                entry_cutoff: "14:30",
                square_off_time: "15:15",
                candle_interval_min: 5,
                entry_mode: "candle_close",
                buffer_pct: 0.0005,
                volume_multiplier: 1.5,
                min_range_pct: 0.2,
                max_range_pct: 1.5,
                sl_mode: "range",
                option_sl_pct: 20.0,
                risk_reward: 2.0,
                enable_trailing_sl: true,
                max_trades_per_day: 2,
                daily_max_loss: -2000.0,
            },
        },
        {
            id: "orb_banknifty",
            strategy: "orb",
            enabled: false,
            index: "BANKNIFTY",
            exchange: "NSE",
            product: "MIS",
            lots: 1,
            lot_size_override: null,
            strike_offset: 0,
            params: {
                window_minutes: 15,
                entry_cutoff: "14:30",
                square_off_time: "15:15",
                candle_interval_min: 5,
                entry_mode: "candle_close",
                buffer_pct: 0.0005,
                volume_multiplier: 1.5,
                min_range_pct: 0.2,
                max_range_pct: 1.5,
                sl_mode: "range",
                option_sl_pct: 20.0,
                risk_reward: 2.0,
                enable_trailing_sl: true,
                max_trades_per_day: 2,
                daily_max_loss: -3000.0,
            },
        },
        {
            id: "orb_sensex",
            strategy: "orb",
            enabled: true,
            index: "SENSEX",
            exchange: "BSE",
            product: "MIS",
            lots: 1,
            lot_size_override: null,
            strike_offset: 0,
            params: {
                window_minutes: 15,
                entry_cutoff: "14:30",
                square_off_time: "15:15",
                candle_interval_min: 5,
                entry_mode: "candle_close",
                buffer_pct: 0.0005,
                volume_multiplier: 1.5,
                min_range_pct: 0.2,
                max_range_pct: 1.5,
                sl_mode: "range",
                option_sl_pct: 20.0,
                risk_reward: 2.0,
                enable_trailing_sl: true,
                max_trades_per_day: 2,
                daily_max_loss: -2500.0,
            },
        },
    ];

    const DEFAULT_FEATURE_FLAGS = [
        {
            key: "trailing_sl_breakeven",
            name: "1:1 Breakeven Trailing Stop-Loss",
            category: "Risk Engine",
            envTag: "CORE",
            enabled: true,
            description: "Automatically shifts option & spot stop-loss to entry cost once 1:1 Risk-to-Reward is reached.",
            warning: "Disabling removes automated breakeven protection on winning breakouts.",
        },
        {
            key: "opening_range_filter",
            name: "Opening Range Width Filter (0.2% – 1.5%)",
            category: "Signal Quality",
            envTag: "CORE",
            enabled: true,
            description: "Skips trading sessions with exhausted wide opening gaps (>1.5%) or low-volatility chop (<0.2%).",
            warning: "Disabling allows entries on high-whipsaw gap days.",
        },
        {
            key: "volume_confirmation",
            name: "1.5x ORB Volume Confirmation",
            category: "Signal Quality",
            envTag: "CORE",
            enabled: true,
            description: "Requires breakout candle volume > 1.5x average ORB volume (auto-bypassed if spot feed reports 0 volume).",
            warning: "Disabling accepts low-conviction breakouts without volume expansion.",
        },
        {
            key: "broker_side_sl_order",
            name: "Exchange-Side SL-M Protective Order",
            category: "Execution Safety",
            envTag: "PROD",
            enabled: true,
            description: "Places a matching SL-M order immediately after entry to protect against VPS or network outages.",
            warning: "Dependency warning: Without broker-side SL-M, positions rely solely on polling ticks.",
        },
        {
            key: "hard_1515_square_off",
            name: "Hard 15:15 IST Intraday Square-Off",
            category: "Execution Safety",
            envTag: "PROD",
            enabled: true,
            description: "Cancels open SL orders and squares off MIS positions at 15:15 IST before Groww's 15:20 auto-square-off.",
            warning: "Critical warning: Disabling risks broker auto-square-off penalties at 15:20 IST.",
        },
    ];

    function deepClone(obj) {
        return JSON.parse(JSON.stringify(obj));
    }

    function buildDefaultPersisted() {
        return {
            ui: {
                theme: "light",
                sidebarCollapsed: false,
            },
            runtime: {
                mode: "PAPER",
                configFile: "config/strategies.json",
                pollIntervalSeconds: 5,
                dataDir: "data",
            },
            strategies: deepClone(DEFAULT_STRATEGIES),
            featureFlags: deepClone(DEFAULT_FEATURE_FLAGS),
            auditLog: [
                {
                    id: "evt-init",
                    timestamp: new Date().toISOString(),
                    actor: "system",
                    action: "PORTAL_INIT",
                    target: "config/strategies.json",
                    detail: "Loaded default Groww Algo multi-strategy configuration (PAPER mode).",
                },
            ],
        };
    }

    /* ======================================================================
       2. STORAGE ADAPTER (localStorage + JSON Import / Export)
       ====================================================================== */
    const StorageAdapter = {
        load() {
            try {
                const raw = window.localStorage.getItem(STORAGE_KEY);
                if (!raw) return buildDefaultPersisted();
                const parsed = JSON.parse(raw);
                const defaults = buildDefaultPersisted();
                return {
                    ui: { ...defaults.ui, ...(parsed.ui || {}) },
                    runtime: { ...defaults.runtime, ...(parsed.runtime || {}) },
                    strategies: Array.isArray(parsed.strategies) && parsed.strategies.length
                        ? parsed.strategies
                        : defaults.strategies,
                    featureFlags: Array.isArray(parsed.featureFlags) && parsed.featureFlags.length
                        ? parsed.featureFlags
                        : defaults.featureFlags,
                    auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : defaults.auditLog,
                };
            } catch {
                return buildDefaultPersisted();
            }
        },

        save(persisted) {
            try {
                window.localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
                return true;
            } catch {
                return false;
            }
        },

        reset() {
            const fresh = buildDefaultPersisted();
            this.save(fresh);
            return fresh;
        },

        exportStrategiesPayload(strategies) {
            return {
                strategies: strategies.map((s) => ({
                    id: s.id,
                    strategy: s.strategy,
                    enabled: Boolean(s.enabled),
                    index: s.index,
                    exchange: s.exchange,
                    product: s.product,
                    lots: Number(s.lots),
                    lot_size_override: s.lot_size_override === null || s.lot_size_override === ""
                        ? null
                        : Number(s.lot_size_override),
                    strike_offset: Number(s.strike_offset || 0),
                    params: deepClone(s.params || {}),
                })),
            };
        },
    };

    /* ======================================================================
       3. VALIDATOR (Client-Side Schema & Bounds Checking)
       ====================================================================== */
    const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
    const ID_RE = /^[a-zA-Z0-9_-]+$/;

    const Validator = {
        validateStrategy(entry, allStrategies = [], ignoreId = null) {
            const errors = {};
            if (!entry.id || !ID_RE.test(entry.id)) {
                errors.id = "ID must contain only letters, numbers, '-' or '_'.";
            } else if (
                allStrategies.some((s) => s.id === entry.id && s.id !== ignoreId)
            ) {
                errors.id = `Strategy ID '${entry.id}' already exists.`;
            }

            if (!SUPPORTED_INDICES.includes(entry.index)) {
                errors.index = `Index must be one of: ${SUPPORTED_INDICES.join(", ")}.`;
            }

            const lots = Number(entry.lots);
            if (!Number.isInteger(lots) || lots < 1 || lots > 100) {
                errors.lots = "Lots must be an integer between 1 and 100.";
            }

            if (entry.lot_size_override !== null && entry.lot_size_override !== "") {
                const lso = Number(entry.lot_size_override);
                if (!Number.isInteger(lso) || lso < 1) {
                    errors.lot_size_override = "Lot size override must be a positive integer or blank.";
                }
            }

            const offset = Number(entry.strike_offset);
            if (!Number.isInteger(offset) || offset < 0 || offset > 5) {
                errors.strike_offset = "Strike offset must be an integer from 0 (ATM) to 5.";
            }

            const p = entry.params || {};
            const win = Number(p.window_minutes);
            if (!Number.isInteger(win) || win < 5 || win > 60) {
                errors.window_minutes = "Opening range window must be 5 to 60 minutes.";
            }

            if (!HHMM_RE.test(String(p.entry_cutoff || ""))) {
                errors.entry_cutoff = "Use HH:MM 24h format (e.g. 14:30).";
            }

            if (!HHMM_RE.test(String(p.square_off_time || ""))) {
                errors.square_off_time = "Use HH:MM 24h format (e.g. 15:15).";
            }

            const minR = Number(p.min_range_pct);
            const maxR = Number(p.max_range_pct);
            if (Number.isNaN(minR) || minR < 0 || minR > 10) {
                errors.min_range_pct = "Min range % must be between 0 and 10.";
            }
            if (Number.isNaN(maxR) || maxR < 0.1 || maxR > 20) {
                errors.max_range_pct = "Max range % must be between 0.1 and 20.";
            }
            if (!errors.min_range_pct && !errors.max_range_pct && minR >= maxR) {
                errors.max_range_pct = "Max range % must be greater than Min range %.";
            }

            const optSl = Number(p.option_sl_pct);
            if (Number.isNaN(optSl) || optSl < 1 || optSl > 80) {
                errors.option_sl_pct = "Option SL % must be between 1 and 80.";
            }

            const rr = Number(p.risk_reward);
            if (Number.isNaN(rr) || rr < 0.5 || rr > 10) {
                errors.risk_reward = "Risk:Reward ratio must be between 0.5 and 10.";
            }

            const maxTrades = Number(p.max_trades_per_day);
            if (!Number.isInteger(maxTrades) || maxTrades < 1 || maxTrades > 10) {
                errors.max_trades_per_day = "Max trades/day must be an integer between 1 and 10.";
            }

            const maxLoss = Number(p.daily_max_loss);
            if (Number.isNaN(maxLoss) || maxLoss > 0) {
                errors.daily_max_loss = "Daily max loss must be 0 or negative (e.g. -2000).";
            }

            return { valid: Object.keys(errors).length === 0, errors };
        },

        validateImportedPayload(parsed) {
            if (!parsed || !Array.isArray(parsed.strategies) || parsed.strategies.length === 0) {
                return { valid: false, message: "JSON must contain a non-empty 'strategies' array." };
            }
            const seen = new Set();
            for (const item of parsed.strategies) {
                if (!item.id || seen.has(item.id)) {
                    return { valid: false, message: `Missing or duplicate strategy id: ${item.id}` };
                }
                seen.add(item.id);
                const check = this.validateStrategy(item);
                if (!check.valid) {
                    const firstErr = Object.entries(check.errors)[0];
                    return {
                        valid: false,
                        message: `Invalid field '${firstErr[0]}' in '${item.id}': ${firstErr[1]}`,
                    };
                }
            }
            return { valid: true, message: "Valid strategies.json schema." };
        },
    };

    /* ======================================================================
       4. API ADAPTER (Optional Live Sync with FastAPI Backend)
       ====================================================================== */
    const ApiAdapter = {
        canUseApi() {
            return window.location.protocol === "http:" || window.location.protocol === "https:";
        },

        async fetchJson(url, options = {}) {
            const resp = await fetch(url, {
                headers: { "Content-Type": "application/json", ...(options.headers || {}) },
                ...options,
            });
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok) {
                const detail = typeof data.detail === "string"
                    ? data.detail
                    : JSON.stringify(data.detail || resp.statusText);
                throw new Error(detail);
            }
            return data;
        },

        async checkHealth() {
            if (!this.canUseApi()) {
                return { connected: false, apiLive: false, dbReady: false };
            }
            try {
                await this.fetchJson("/health/live");
                let dbReady = false;
                try {
                    await this.fetchJson("/health/ready");
                    dbReady = true;
                } catch {
                    dbReady = false;
                }
                return { connected: true, apiLive: true, dbReady };
            } catch {
                return { connected: false, apiLive: false, dbReady: false };
            }
        },

        async getStrategies() {
            return this.fetchJson("/strategies");
        },

        async saveStrategies(payload) {
            return this.fetchJson("/strategies", {
                method: "PUT",
                body: JSON.stringify(payload),
            });
        },

        async simulateStrategy(strategyId) {
            return this.fetchJson(`/strategies/${encodeURIComponent(strategyId)}/simulate`, {
                method: "POST",
            });
        },
    };

    /* ======================================================================
       5. REACTIVE STATE STORE (Proxy + Pub/Sub)
       ====================================================================== */
    function createStore(initialPersisted) {
        const listeners = new Set();

        const rawState = {
            ...initialPersisted,
            activeView: "overview",
            searchQuery: "",
            flagStatusFilter: "all",
            flagCategoryFilter: "all",
            selectedConfigTab: "strategy",
            selectedStrategyId: initialPersisted.strategies[0]?.id || "",
            draftStrategy: initialPersisted.strategies[0]
                ? deepClone(initialPersisted.strategies[0])
                : null,
            draftDirty: false,
            draftErrors: {},
            apiHealth: { connected: false, apiLive: false, dbReady: false },
            simResults: {},
            simLoadingId: null,
        };

        const notify = () => {
            listeners.forEach((fn) => fn(proxyState));
        };

        const persist = () => {
            StorageAdapter.save({
                ui: rawState.ui,
                runtime: rawState.runtime,
                strategies: rawState.strategies,
                featureFlags: rawState.featureFlags,
                auditLog: rawState.auditLog.slice(0, 100),
            });
        };

        const proxyState = new Proxy(rawState, {
            set(target, prop, value) {
                target[prop] = value;
                if (["ui", "runtime", "strategies", "featureFlags", "auditLog"].includes(prop)) {
                    persist();
                }
                notify();
                return true;
            },
        });

        return {
            state: proxyState,
            subscribe(fn) {
                listeners.add(fn);
                return () => listeners.delete(fn);
            },
            recordAudit(action, target, detail, actor = "admin") {
                const entry = {
                    id: `evt-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
                    timestamp: new Date().toISOString(),
                    actor,
                    action,
                    target,
                    detail,
                };
                proxyState.auditLog = [entry, ...rawState.auditLog].slice(0, 100);
            },
            persistNow: persist,
            notify,
        };
    }

    const store = createStore(StorageAdapter.load());

    /* ======================================================================
       6. TOASTS & MODAL HELPERS
       ====================================================================== */
    function showToast(message, variant = "info") {
        const region = document.getElementById("toastRegion");
        const el = document.createElement("div");
        el.className = `toast toast-${variant}`;
        el.textContent = message;
        region.appendChild(el);
        window.setTimeout(() => {
            el.remove();
        }, 3600);
    }

    const Modal = {
        open({ title, bodyHtml, footerHtml, onMount }) {
            const overlay = document.getElementById("modalOverlay");
            document.getElementById("modalTitle").textContent = title;
            document.getElementById("modalBody").innerHTML = bodyHtml;
            document.getElementById("modalFooter").innerHTML = footerHtml;
            overlay.hidden = false;
            if (typeof onMount === "function") onMount();
        },
        close() {
            document.getElementById("modalOverlay").hidden = true;
        },
    };

    /* ======================================================================
       7. HTML ESCAPING & FORMATTING UTILITIES
       ====================================================================== */
    function esc(value) {
        return String(value ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function formatINR(amount) {
        const num = Number(amount || 0);
        const sign = num > 0 ? "+" : "";
        return `${sign}₹${num.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
    }

    function formatTime(iso) {
        try {
            return new Date(iso).toLocaleString("en-IN", {
                timeZone: "Asia/Kolkata",
                hour12: false,
                month: "short",
                day: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
            }) + " IST";
        } catch {
            return String(iso);
        }
    }

    function estimateQuantity(strat) {
        const baseLot = strat.lot_size_override || INDEX_LOT_HINTS[strat.index] || 50;
        return Number(strat.lots || 1) * Number(baseLot);
    }

    /* ======================================================================
       8. DECLARATIVE VIEW RENDERERS
       ====================================================================== */
    function renderOverview(state) {
        const activeStrats = state.strategies.filter((s) => s.enabled);
        const activeFlags = state.featureFlags.filter((f) => f.enabled);
        const totalLots = activeStrats.reduce((acc, s) => acc + Number(s.lots || 0), 0);
        const totalRiskCap = activeStrats.reduce(
            (acc, s) => acc + Math.abs(Number(s.params?.daily_max_loss ?? -2000)),
            0,
        );

        const q = state.searchQuery.trim().toLowerCase();
        const filteredStrats = state.strategies.filter((s) =>
            !q || s.id.toLowerCase().includes(q) || s.index.toLowerCase().includes(q) || s.strategy.toLowerCase().includes(q),
        );

        const recentLogs = state.auditLog.slice(0, 6);

        return `
            <section class="kpi-grid" aria-label="Key platform metrics">
                <article class="card kpi-card">
                    <div class="kpi-label">Active Strategies</div>
                    <div class="kpi-value">${activeStrats.length} / ${state.strategies.length}</div>
                    <div class="kpi-meta">${activeFlags.length}/${state.featureFlags.length} safety guards active</div>
                </article>
                <article class="card kpi-card kpi-safe">
                    <div class="kpi-label">Execution Mode</div>
                    <div class="kpi-value">${esc(state.runtime.mode)}</div>
                    <div class="kpi-meta">${state.runtime.mode === "PAPER" ? "Live orders blocked (.env)" : "LIVE ORDERS ENABLED"}</div>
                </article>
                <article class="card kpi-card kpi-info">
                    <div class="kpi-label">Active Lot Exposure</div>
                    <div class="kpi-value">${totalLots} lot${totalLots === 1 ? "" : "s"}</div>
                    <div class="kpi-meta">${activeStrats.map((s) => `${s.index}:${estimateQuantity(s)}`).join(" · ") || "No active exposure"}</div>
                </article>
                <article class="card kpi-card kpi-warn">
                    <div class="kpi-label">Daily Risk Cap</div>
                    <div class="kpi-value">₹${totalRiskCap.toLocaleString("en-IN")}</div>
                    <div class="kpi-meta">Hard square-off @ 15:15 IST</div>
                </article>
            </section>

            <section class="two-col-grid">
                <article class="card">
                    <div class="card-header">
                        <div>
                            <h2 class="card-title">Quick Strategy Controls &amp; Paper Sim</h2>
                            <p class="card-desc">Toggle active strategies or run an isolated offline paper simulation.</p>
                        </div>
                        <button type="button" class="btn btn-secondary btn-sm" data-action="open-add-strategy">+ Add Strategy</button>
                    </div>
                    <div class="list-stack">
                        ${filteredStrats.length ? filteredStrats.map((s) => renderOverviewStrategyRow(s, state)).join("") : '<div class="empty-state">No strategies match your search filter.</div>'}
                    </div>
                </article>

                <article class="card">
                    <div class="card-header">
                        <div>
                            <h2 class="card-title">System Health &amp; Recent Activity</h2>
                            <p class="card-desc">Live FastAPI status and latest configuration audit events.</p>
                        </div>
                        <button type="button" class="btn btn-ghost btn-sm" data-action="goto-view" data-view="inspector">Full Log</button>
                    </div>
                    <div class="tag-row" style="margin-bottom: 14px;">
                        <span class="tag ${state.apiHealth.apiLive ? "tag-success" : "tag-warn"}">
                            API: ${state.apiHealth.apiLive ? "ONLINE (/health/live)" : "LOCAL STORAGE MODE"}
                        </span>
                        <span class="tag ${state.apiHealth.dbReady ? "tag-success" : "tag-info"}">
                            PostgreSQL: ${state.apiHealth.dbReady ? "CONNECTED" : "DEFERRED"}
                        </span>
                        <span class="tag tag-accent">TZ: Asia/Kolkata (IST)</span>
                    </div>
                    <div class="table-wrap">
                        <table>
                            <thead>
                                <tr>
                                    <th>Time (IST)</th>
                                    <th>Action</th>
                                    <th>Target</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${recentLogs.map((log) => `
                                    <tr>
                                        <td class="mono">${esc(formatTime(log.timestamp))}</td>
                                        <td><span class="tag">${esc(log.action)}</span></td>
                                        <td>
                                            <div class="mono">${esc(log.target)}</div>
                                            <div class="field-hint">${esc(log.detail)}</div>
                                        </td>
                                    </tr>
                                `).join("")}
                            </tbody>
                        </table>
                    </div>
                </article>
            </section>
        `;
    }

    function renderOverviewStrategyRow(s, state) {
        const sim = state.simResults[s.id];
        const isSimRunning = state.simLoadingId === s.id;
        const exchTagClass = s.exchange === "BSE" ? "tag-bse" : "tag-accent";
        return `
            <div class="feature-row ${s.enabled ? "is-enabled" : ""}">
                <div class="feature-main">
                    <div class="feature-title-line">
                        <span class="feature-name">${esc(s.id)}</span>
                        <span class="tag ${exchTagClass}">${esc(s.exchange)}:${esc(s.index)}</span>
                        <span class="tag">${esc(s.strategy.toUpperCase())}</span>
                        <span class="tag">${esc(s.lots)} lot (${estimateQuantity(s)} qty)</span>
                    </div>
                    <div class="param-chips">
                        <span class="param-chip">${esc(s.params.window_minutes)}m ORB</span>
                        <span class="param-chip">${esc(s.params.entry_mode)}</span>
                        <span class="param-chip">SL ${esc(s.params.option_sl_pct)}% (${esc(s.params.sl_mode)})</span>
                        <span class="param-chip">R:R 1:${esc(s.params.risk_reward)}</span>
                    </div>
                    ${sim ? `
                        <div class="sim-result">
                            <div class="sim-metrics">
                                <span>ORB: ${sim.opening_range.low}–${sim.opening_range.high}</span>
                                <span>Trades: ${sim.trades_today}</span>
                                <span class="${sim.realized_pnl >= 0 ? "pnl-pos" : "pnl-neg"}">Sim PnL: ${formatINR(sim.realized_pnl)}</span>
                            </div>
                            <div class="field-hint">
                                ${sim.trade_history.map((t) => `${t.option_type} ${t.trading_symbol} (${t.exit_reason}: ${formatINR(t.pnl)})`).join(" · ")}
                            </div>
                        </div>
                    ` : ""}
                </div>
                <div class="feature-controls">
                    <button
                        type="button"
                        class="btn btn-secondary btn-sm"
                        data-action="simulate-strategy"
                        data-id="${esc(s.id)}"
                        ${isSimRunning ? "disabled" : ""}
                    >
                        ${isSimRunning ? "Simulating..." : "Run Sim"}
                    </button>
                    <button
                        type="button"
                        class="switch"
                        role="switch"
                        aria-checked="${s.enabled ? "true" : "false"}"
                        aria-label="Toggle strategy ${esc(s.id)}"
                        data-action="toggle-strategy"
                        data-id="${esc(s.id)}"
                    ></button>
                </div>
            </div>
        `;
    }

    function renderFlags(state) {
        const q = state.searchQuery.trim().toLowerCase();
        const statusFilter = state.flagStatusFilter;

        const matchItem = (enabled, text) => {
            if (statusFilter === "enabled" && !enabled) return false;
            if (statusFilter === "disabled" && enabled) return false;
            return !q || text.toLowerCase().includes(q);
        };

        const strategies = state.strategies.filter((s) =>
            matchItem(s.enabled, `${s.id} ${s.index} ${s.strategy} ${s.product}`),
        );
        const flags = state.featureFlags.filter((f) =>
            matchItem(f.enabled, `${f.key} ${f.name} ${f.category} ${f.description}`),
        );

        return `
            <div class="toolbar">
                <div class="segmented" role="group" aria-label="Filter by status">
                    ${["all", "enabled", "disabled"].map((st) => `
                        <button
                            type="button"
                            class="seg-btn ${statusFilter === st ? "is-active" : ""}"
                            data-action="set-flag-filter"
                            data-filter="${st}"
                        >${st[0].toUpperCase() + st.slice(1)}</button>
                    `).join("")}
                </div>
                <div class="tag-row">
                    <button type="button" class="btn btn-primary btn-sm" data-action="open-add-strategy">+ Add Strategy Instance</button>
                </div>
            </div>

            <section class="card">
                <div class="card-header">
                    <div>
                        <h2 class="card-title">Trading Strategy Instances (config/strategies.json)</h2>
                        <p class="card-desc">Enable or disable individual strategy instances by index and lot allocation.</p>
                    </div>
                    <span class="tag tag-info">${strategies.length} shown</span>
                </div>
                <div class="list-stack">
                    ${strategies.length ? strategies.map((s) => `
                        <div class="feature-row ${s.enabled ? "is-enabled" : ""}">
                            <div class="feature-main">
                                <div class="feature-title-line">
                                    <span class="feature-name">${esc(s.id)}</span>
                                    <span class="tag ${s.exchange === "BSE" ? "tag-bse" : "tag-accent"}">${esc(s.exchange)}:${esc(s.index)}</span>
                                    <span class="tag">${esc(s.product)}</span>
                                    <span class="tag ${s.enabled ? "tag-success" : ""}">${s.enabled ? "ACTIVE" : "INACTIVE"}</span>
                                    <span class="tag">${esc(s.lots)} lot${s.lots > 1 ? "s" : ""} (${estimateQuantity(s)} qty)</span>
                                </div>
                                <p class="feature-desc">
                                    Strategy package: <code>app/strategies/${esc(s.strategy)}/</code> · Strike offset: ${s.strike_offset === 0 ? "ATM" : `${s.strike_offset}-step ITM`} · Daily max loss: ${formatINR(s.params.daily_max_loss)}
                                </p>
                                ${s.enabled && state.runtime.mode === "PAPER" ? `
                                    <div class="feature-warning">Paper mode active (ENABLE_LIVE_ORDERS=false): simulated fills only; no real Groww orders submitted.</div>
                                ` : ""}
                            </div>
                            <div class="feature-controls">
                                <button type="button" class="btn btn-ghost btn-sm" data-action="edit-strategy" data-id="${esc(s.id)}">Configure</button>
                                <button
                                    type="button"
                                    class="switch"
                                    role="switch"
                                    aria-checked="${s.enabled ? "true" : "false"}"
                                    aria-label="Toggle ${esc(s.id)}"
                                    data-action="toggle-strategy"
                                    data-id="${esc(s.id)}"
                                ></button>
                            </div>
                        </div>
                    `).join("") : '<div class="empty-state">No strategies match the current filter.</div>'}
                </div>
            </section>

            <section class="card">
                <div class="card-header">
                    <div>
                        <h2 class="card-title">ORB Risk &amp; Execution Guardrails</h2>
                        <p class="card-desc">Platform feature toggles controlling confirmation filters and intraday risk protections.</p>
                    </div>
                    <span class="tag tag-info">${flags.length} shown</span>
                </div>
                <div class="list-stack">
                    ${flags.length ? flags.map((f) => `
                        <div class="feature-row ${f.enabled ? "is-enabled" : ""}">
                            <div class="feature-main">
                                <div class="feature-title-line">
                                    <span class="feature-name">${esc(f.name)}</span>
                                    <span class="tag tag-accent">${esc(f.category)}</span>
                                    <span class="tag ${f.envTag === "PROD" ? "tag-warn" : "tag-info"}">${esc(f.envTag)}</span>
                                </div>
                                <p class="feature-desc">${esc(f.description)}</p>
                                ${!f.enabled ? `<div class="feature-warning">${esc(f.warning)}</div>` : ""}
                            </div>
                            <div class="feature-controls">
                                <button
                                    type="button"
                                    class="switch"
                                    role="switch"
                                    aria-checked="${f.enabled ? "true" : "false"}"
                                    aria-label="Toggle ${esc(f.name)}"
                                    data-action="toggle-flag"
                                    data-key="${esc(f.key)}"
                                ></button>
                            </div>
                        </div>
                    `).join("") : '<div class="empty-state">No feature flags match the current filter.</div>'}
                </div>
            </section>
        `;
    }

    function renderConfig(state) {
        const draft = state.draftStrategy;
        const errors = state.draftErrors || {};
        const committed = state.strategies.find((s) => s.id === state.selectedStrategyId);

        const isFieldDirty = (key, isParam = false) => {
            if (!committed || !draft) return false;
            const a = isParam ? committed.params?.[key] : committed[key];
            const b = isParam ? draft.params?.[key] : draft[key];
            return String(a ?? "") !== String(b ?? "");
        };

        const fieldHtml = (key, label, inputHtml, hint = "", isParam = false) => `
            <div class="field ${isFieldDirty(key, isParam) ? "is-dirty" : ""} ${errors[key] ? "has-error" : ""}">
                <label for="cfg_${key}">${esc(label)}</label>
                ${inputHtml}
                ${errors[key] ? `<span class="field-error">${esc(errors[key])}</span>` : hint ? `<span class="field-hint">${esc(hint)}</span>` : ""}
            </div>
        `;

        return `
            <div class="toolbar">
                <div class="segmented" role="tablist" aria-label="Configuration sections">
                    <button type="button" role="tab" aria-selected="${state.selectedConfigTab === "strategy"}" class="seg-btn ${state.selectedConfigTab === "strategy" ? "is-active" : ""}" data-action="set-config-tab" data-tab="strategy">Per-Strategy Parameters</button>
                    <button type="button" role="tab" aria-selected="${state.selectedConfigTab === "runtime"}" class="seg-btn ${state.selectedConfigTab === "runtime" ? "is-active" : ""}" data-action="set-config-tab" data-tab="runtime">Global Runtime &amp; Safety</button>
                </div>
                ${state.selectedConfigTab === "strategy" ? `
                    <div class="strategy-picker-wrap">
                        <label for="strategySelector" class="field-hint" style="font-weight:600;">Editing:</label>
                        <select id="strategySelector" class="search-input strategy-picker-select">
                            ${state.strategies.map((s) => `
                                <option value="${esc(s.id)}" ${s.id === state.selectedStrategyId ? "selected" : ""}>
                                    ${esc(s.id)} (${esc(s.index)} · ${s.enabled ? "ON" : "OFF"})
                                </option>
                            `).join("")}
                        </select>
                        <button type="button" class="btn btn-secondary btn-sm" data-action="open-add-strategy">+ New</button>
                    </div>
                ` : ""}
            </div>

            ${state.selectedConfigTab === "strategy" && draft ? `
                <form class="card" id="strategyConfigForm" novalidate>
                    <div class="card-header">
                        <div>
                            <h2 class="card-title">Strategy: <span class="mono">${esc(draft.id)}</span></h2>
                            <p class="card-desc">Changes save to localStorage and sync to FastAPI (<code>PUT /strategies</code>) when connected.</p>
                        </div>
                        <div class="tag-row">
                            <span class="tag tag-accent">Est. Qty: ${estimateQuantity(draft)}</span>
                            ${state.strategies.length > 1 ? `<button type="button" class="btn btn-danger btn-sm" data-action="confirm-delete-strategy" data-id="${esc(draft.id)}">Remove</button>` : ""}
                        </div>
                    </div>

                    <div class="form-grid">
                        ${fieldHtml(
                            "index",
                            "Target Index",
                            `<select id="cfg_index" name="index">
                                ${SUPPORTED_INDICES.map((idx) => `<option value="${idx}" ${draft.index === idx ? "selected" : ""}>${idx} (std lot ${INDEX_LOT_HINTS[idx]})</option>`).join("")}
                            </select>`,
                            "Spot index tracked for ORB range",
                        )}
                        ${fieldHtml(
                            "lots",
                            "Number of Lots",
                            `<input id="cfg_lots" name="lots" type="number" min="1" max="100" step="1" value="${esc(draft.lots)}" required>`,
                            "Multiplied by Groww contract lot_size",
                        )}
                        ${fieldHtml(
                            "lot_size_override",
                            "Lot Size Override (Optional)",
                            `<input id="cfg_lot_size_override" name="lot_size_override" type="number" min="1" step="1" placeholder="Auto from Groww" value="${esc(draft.lot_size_override ?? "")}">`,
                            "Leave blank to use live Groww lot_size",
                        )}
                        ${fieldHtml(
                            "strike_offset",
                            "Strike Offset (0=ATM, 1=ITM)",
                            `<input id="cfg_strike_offset" name="strike_offset" type="number" min="0" max="5" step="1" value="${esc(draft.strike_offset)}">`,
                            "Steps ITM for CE (lower) / PE (higher)",
                        )}
                        ${fieldHtml(
                            "window_minutes",
                            "ORB Window (Minutes)",
                            `<input id="cfg_window_minutes" name="param.window_minutes" type="number" min="5" max="60" step="5" value="${esc(draft.params.window_minutes)}">`,
                            "15 = 09:15–09:30 IST, 30 = 09:15–09:45 IST",
                            true,
                        )}
                        ${fieldHtml(
                            "entry_mode",
                            "Entry Trigger Mode",
                            `<select id="cfg_entry_mode" name="param.entry_mode">
                                <option value="candle_close" ${draft.params.entry_mode === "candle_close" ? "selected" : ""}>5m Candle Close + Volume</option>
                                <option value="ltp_buffer" ${draft.params.entry_mode === "ltp_buffer" ? "selected" : ""}>Real-time LTP + Buffer</option>
                            </select>`,
                            "Strategy breakout confirmation mode",
                            true,
                        )}
                        ${fieldHtml(
                            "sl_mode",
                            "Spot Invalidation SL Mode",
                            `<select id="cfg_sl_mode" name="param.sl_mode">
                                <option value="range" ${draft.params.sl_mode === "range" ? "selected" : ""}>Conservative (Opposite ORB Edge)</option>
                                <option value="midpoint" ${draft.params.sl_mode === "midpoint" ? "selected" : ""}>Tight (ORB Midpoint)</option>
                            </select>`,
                            "Spot-level stop-loss rule",
                            true,
                        )}
                        ${fieldHtml(
                            "option_sl_pct",
                            "Option Premium SL (%)",
                            `<input id="cfg_option_sl_pct" name="param.option_sl_pct" type="number" min="1" max="80" step="0.5" value="${esc(draft.params.option_sl_pct)}">`,
                            "Blueprint recommends 20% – 25%",
                            true,
                        )}
                        ${fieldHtml(
                            "risk_reward",
                            "Take-Profit Ratio (1:N)",
                            `<input id="cfg_risk_reward" name="param.risk_reward" type="number" min="0.5" max="10" step="0.1" value="${esc(draft.params.risk_reward)}">`,
                            "Default 2.0 (1:2 Risk-to-Reward)",
                            true,
                        )}
                        ${fieldHtml(
                            "min_range_pct",
                            "Min ORB Width (%)",
                            `<input id="cfg_min_range_pct" name="param.min_range_pct" type="number" min="0" max="10" step="0.05" value="${esc(draft.params.min_range_pct)}">`,
                            "Skips narrow chop (< 0.2%)",
                            true,
                        )}
                        ${fieldHtml(
                            "max_range_pct",
                            "Max ORB Width (%)",
                            `<input id="cfg_max_range_pct" name="param.max_range_pct" type="number" min="0.1" max="20" step="0.1" value="${esc(draft.params.max_range_pct)}">`,
                            "Skips exhausted gaps (> 1.5%)",
                            true,
                        )}
                        ${fieldHtml(
                            "max_trades_per_day",
                            "Max Trades / Day",
                            `<input id="cfg_max_trades_per_day" name="param.max_trades_per_day" type="number" min="1" max="10" step="1" value="${esc(draft.params.max_trades_per_day)}">`,
                            "Max 1 CE + 1 PE (2 total)",
                            true,
                        )}
                        ${fieldHtml(
                            "daily_max_loss",
                            "Daily Max Loss Circuit Breaker (INR)",
                            `<input id="cfg_daily_max_loss" name="param.daily_max_loss" type="number" max="0" step="100" value="${esc(draft.params.daily_max_loss)}">`,
                            "Negative INR threshold (e.g. -2000)",
                            true,
                        )}
                        ${fieldHtml(
                            "entry_cutoff",
                            "Entry Cutoff Time (IST)",
                            `<input id="cfg_entry_cutoff" name="param.entry_cutoff" type="text" value="${esc(draft.params.entry_cutoff)}">`,
                            "No new entries after 14:30 IST",
                            true,
                        )}
                        ${fieldHtml(
                            "square_off_time",
                            "Hard Square-Off Time (IST)",
                            `<input id="cfg_square_off_time" name="param.square_off_time" type="text" value="${esc(draft.params.square_off_time)}">`,
                            "Exit MIS positions before 15:20",
                            true,
                        )}
                    </div>

                    <div class="form-actions">
                        <span class="field-hint">${state.draftDirty ? "Unsaved changes detected." : "All fields match saved configuration."}</span>
                        <div class="tag-row">
                            <button type="button" class="btn btn-ghost" data-action="discard-config" ${state.draftDirty ? "" : "disabled"}>Discard Changes</button>
                            <button type="submit" class="btn btn-primary" ${state.draftDirty ? "" : "disabled"}>Save Configuration</button>
                        </div>
                    </div>
                </form>
            ` : renderRuntimeTab(state)}
        `;
    }

    function renderRuntimeTab(state) {
        return `
            <article class="card">
                <div class="card-header">
                    <div>
                        <h2 class="card-title">Global Runtime &amp; Security Locks</h2>
                        <p class="card-desc">Credentials and live-order gates are intentionally read-only in this portal and managed via <code>.env</code>.</p>
                    </div>
                    <span class="tag ${state.runtime.mode === "PAPER" ? "tag-success" : "tag-danger"}">${esc(state.runtime.mode)} MODE</span>
                </div>
                <div class="form-grid">
                    <div class="field">
                        <label for="rt_mode">Execution Safety Gate (.env)</label>
                        <input id="rt_mode" type="text" value="${state.runtime.mode === "PAPER" ? "ENABLE_LIVE_ORDERS=false (Locked Safe)" : "ENABLE_LIVE_ORDERS=true"}" disabled>
                        <span class="field-hint">Never editable via browser UI for safety.</span>
                    </div>
                    <div class="field">
                        <label for="rt_file">Strategies Setup Path</label>
                        <input id="rt_file" type="text" value="${esc(state.runtime.configFile)}" disabled>
                        <span class="field-hint">Controlled by STRATEGIES_CONFIG_FILE</span>
                    </div>
                    <div class="field">
                        <label for="rt_tz">Enforced Trading Clock</label>
                        <input id="rt_tz" type="text" value="Asia/Kolkata (IST, UTC+05:30)" disabled>
                        <span class="field-hint">Isolated from host VPS timezone</span>
                    </div>
                </div>
            </article>
        `;
    }

    function renderInspector(state) {
        const exportObj = StorageAdapter.exportStrategiesPayload(state.strategies);
        const jsonString = JSON.stringify(exportObj, null, 2);
        const q = state.searchQuery.trim().toLowerCase();
        const logs = state.auditLog.filter((l) =>
            !q || `${l.action} ${l.target} ${l.detail} ${l.actor}`.toLowerCase().includes(q),
        );

        return `
            <section class="two-col-grid">
                <article class="card">
                    <div class="card-header">
                        <div>
                            <h2 class="card-title">Live <code>config/strategies.json</code></h2>
                            <p class="card-desc">Exact JSON schema consumed by <code>app/strategies/registry.py</code>.</p>
                        </div>
                        <div class="tag-row">
                            <button type="button" class="btn btn-secondary btn-sm" data-action="copy-json">Copy</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-action="download-json">Download .json</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-action="import-json">Import .json</button>
                            <button type="button" class="btn btn-danger btn-sm" data-action="confirm-reset">Reset</button>
                        </div>
                    </div>
                    <pre class="json-viewer" id="jsonViewer"><code>${esc(jsonString)}</code></pre>
                </article>

                <article class="card">
                    <div class="card-header">
                        <div>
                            <h2 class="card-title">Configuration Audit Trail</h2>
                            <p class="card-desc">Persisted history of toggles, parameter edits, simulations, and imports.</p>
                        </div>
                        <div class="tag-row">
                            <span class="tag">${logs.length} events</span>
                            <button type="button" class="btn btn-ghost btn-sm" data-action="clear-audit">Clear</button>
                        </div>
                    </div>
                    <div class="table-wrap" style="max-height:500px;overflow-y:auto;">
                        ${logs.length ? `
                            <table>
                                <thead>
                                    <tr>
                                        <th>Timestamp (IST)</th>
                                        <th>Action</th>
                                        <th>Target &amp; Details</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${logs.map((l) => `
                                        <tr>
                                            <td class="mono">${esc(formatTime(l.timestamp))}</td>
                                            <td><span class="tag">${esc(l.action)}</span></td>
                                            <td>
                                                <div class="mono">${esc(l.target)}</div>
                                                <div class="field-hint">${esc(l.detail)}</div>
                                            </td>
                                        </tr>
                                    `).join("")}
                                </tbody>
                            </table>
                        ` : '<div class="empty-state">No audit events recorded yet.</div>'}
                    </div>
                </article>
            </section>
        `;
    }

    /* ======================================================================
       9. MASTER RENDER & SHELL SYNC
       ====================================================================== */
    function renderAll(state) {
        // Theme & Sidebar state
        document.documentElement.setAttribute("data-theme", state.ui.theme);
        const themeBtn = document.getElementById("themeToggleBtn");
        themeBtn.setAttribute("aria-pressed", state.ui.theme === "dark" ? "true" : "false");

        const shell = document.getElementById("appShell");
        shell.classList.toggle("is-collapsed", Boolean(state.ui.sidebarCollapsed));
        document.getElementById("sidebarCollapseBtn").setAttribute(
            "aria-expanded",
            state.ui.sidebarCollapsed ? "false" : "true",
        );

        // Navigation active states & counters (desktop sidebar + mobile bottom bar)
        const activeCount = state.strategies.filter((s) => s.enabled).length;
        document.getElementById("navActiveCount").textContent = String(activeCount);
        document.getElementById("navDirtyDot").hidden = !state.draftDirty;

        const mobileCountEl = document.getElementById("mobileActiveCount");
        if (mobileCountEl) mobileCountEl.textContent = String(activeCount);
        const mobileDirtyEl = document.getElementById("mobileDirtyDot");
        if (mobileDirtyEl) mobileDirtyEl.hidden = !state.draftDirty;

        document.querySelectorAll(".nav-item, .mobile-nav-item").forEach((btn) => {
            const isActive = btn.dataset.view === state.activeView;
            btn.classList.toggle("is-active", isActive);
            if (isActive) btn.setAttribute("aria-current", "page");
            else btn.removeAttribute("aria-current");
        });

        // Header titles & status badge
        const meta = VIEW_META[state.activeView] || VIEW_META.overview;
        document.getElementById("pageTitle").textContent = meta.title;
        document.getElementById("pageSubtitle").textContent = meta.subtitle;

        const badge = document.getElementById("systemStatusBadge");
        if (state.apiHealth.apiLive) {
            badge.innerHTML = `<span class="status-dot dot-safe"></span><span>API Online · ${esc(state.runtime.mode)}</span>`;
        } else {
            badge.innerHTML = `<span class="status-dot dot-info"></span><span>Standalone · Local</span>`;
        }

        const safetyPill = document.getElementById("sidebarSafetyPill");
        const isLive = state.runtime.mode === "LIVE";
        safetyPill.classList.toggle("is-live", isLive);
        safetyPill.innerHTML = `
            <span class="status-dot ${isLive ? "dot-danger" : "dot-safe"}" aria-hidden="true"></span>
            <span class="nav-label">${isLive ? "LIVE MODE ACTIVE" : "PAPER MODE LOCKED"}</span>
        `;

        // Dirty Banner
        document.getElementById("dirtyBanner").hidden = !state.draftDirty;

        // Main View Content
        const container = document.getElementById("mainContent");
        if (state.activeView === "overview") container.innerHTML = renderOverview(state);
        else if (state.activeView === "flags") container.innerHTML = renderFlags(state);
        else if (state.activeView === "config") container.innerHTML = renderConfig(state);
        else if (state.activeView === "inspector") container.innerHTML = renderInspector(state);
    }

    /* ======================================================================
       10. ACTIONS & BACKEND SYNCHRONIZATION
       ====================================================================== */
    async function syncStrategiesToBackend(strategies) {
        if (!store.state.apiHealth.connected) return false;
        try {
            const payload = StorageAdapter.exportStrategiesPayload(strategies);
            await ApiAdapter.saveStrategies(payload);
            return true;
        } catch (err) {
            showToast(`Saved locally; backend sync failed: ${err.message}`, "warn");
            return false;
        }
    }

    async function syncFromApi({ silent = false } = {}) {
        const health = await ApiAdapter.checkHealth();
        store.state.apiHealth = health;
        if (!health.connected) {
            if (!silent) showToast("FastAPI backend unreachable; using local browser storage.", "info");
            return;
        }
        try {
            const data = await ApiAdapter.getStrategies();
            const normalized = (data.strategies || []).map((s) => ({
                id: s.id,
                strategy: s.strategy,
                enabled: Boolean(s.enabled),
                index: s.index,
                exchange: s.exchange || "NSE",
                product: s.product || "MIS",
                lots: Number(s.lots || 1),
                lot_size_override: s.lot_size_override ?? null,
                strike_offset: Number(s.strike_offset || 0),
                params: {
                    window_minutes: s.params?.window_minutes ?? 15,
                    entry_cutoff: s.params?.entry_cutoff ?? "14:30",
                    square_off_time: s.params?.square_off_time ?? "15:15",
                    candle_interval_min: s.params?.candle_interval_min ?? 5,
                    entry_mode: s.params?.entry_mode ?? "candle_close",
                    buffer_pct: s.params?.buffer_pct ?? 0.0005,
                    volume_multiplier: s.params?.volume_multiplier ?? 1.5,
                    min_range_pct: s.params?.min_range_pct ?? 0.2,
                    max_range_pct: s.params?.max_range_pct ?? 1.5,
                    sl_mode: s.params?.sl_mode ?? "range",
                    option_sl_pct: s.params?.option_sl_pct ?? 20.0,
                    risk_reward: s.params?.risk_reward ?? 2.0,
                    enable_trailing_sl: s.params?.enable_trailing_sl ?? true,
                    max_trades_per_day: s.params?.max_trades_per_day ?? 2,
                    daily_max_loss: s.params?.daily_max_loss ?? -2000.0,
                },
            }));
            store.state.runtime = {
                ...store.state.runtime,
                mode: data.mode || "PAPER",
                configFile: data.config_file || "config/strategies.json",
            };
            if (normalized.length) {
                store.state.strategies = normalized;
                selectStrategyForEdit(normalized[0].id);
            }
            if (!silent) showToast("Synced live configuration from FastAPI backend.", "success");
        } catch (err) {
            if (!silent) showToast(`API sync error: ${err.message}`, "error");
        }
    }

    function selectStrategyForEdit(strategyId) {
        const target = store.state.strategies.find((s) => s.id === strategyId) || store.state.strategies[0];
        store.state.selectedStrategyId = target ? target.id : "";
        store.state.draftStrategy = target ? deepClone(target) : null;
        store.state.draftDirty = false;
        store.state.draftErrors = {};
    }

    async function handleToggleStrategy(id) {
        const updated = store.state.strategies.map((s) =>
            s.id === id ? { ...s, enabled: !s.enabled } : s,
        );
        const changed = updated.find((s) => s.id === id);
        store.state.strategies = updated;
        if (store.state.selectedStrategyId === id && store.state.draftStrategy) {
            store.state.draftStrategy = { ...store.state.draftStrategy, enabled: changed.enabled };
        }
        store.recordAudit(
            changed.enabled ? "STRATEGY_ENABLED" : "STRATEGY_DISABLED",
            id,
            `Set enabled=${changed.enabled} for ${changed.index} (${changed.lots} lot).`,
        );
        const synced = await syncStrategiesToBackend(updated);
        showToast(
            `${id} ${changed.enabled ? "activated" : "deactivated"}${synced ? " & saved to strategies.json" : ""}.`,
            "success",
        );
    }

    function handleToggleFlag(key) {
        const updated = store.state.featureFlags.map((f) =>
            f.key === key ? { ...f, enabled: !f.enabled } : f,
        );
        const changed = updated.find((f) => f.key === key);
        store.state.featureFlags = updated;
        store.recordAudit(
            changed.enabled ? "FLAG_ENABLED" : "FLAG_DISABLED",
            key,
            `${changed.name} set to ${changed.enabled}.`,
        );
        showToast(`${changed.name} ${changed.enabled ? "enabled" : "disabled"}.`, changed.enabled ? "success" : "warn");
    }

    async function handleSaveDraft() {
        const draft = store.state.draftStrategy;
        if (!draft) return;
        const result = Validator.validateStrategy(draft, store.state.strategies, store.state.selectedStrategyId);
        if (!result.valid) {
            store.state.draftErrors = result.errors;
            showToast("Please fix the highlighted validation errors before saving.", "error");
            return;
        }
        const cleaned = deepClone(draft);
        cleaned.lots = Number(cleaned.lots);
        cleaned.lot_size_override = cleaned.lot_size_override === "" || cleaned.lot_size_override === null
            ? null
            : Number(cleaned.lot_size_override);
        cleaned.strike_offset = Number(cleaned.strike_offset);
        cleaned.params.window_minutes = Number(cleaned.params.window_minutes);
        cleaned.params.min_range_pct = Number(cleaned.params.min_range_pct);
        cleaned.params.max_range_pct = Number(cleaned.params.max_range_pct);
        cleaned.params.option_sl_pct = Number(cleaned.params.option_sl_pct);
        cleaned.params.risk_reward = Number(cleaned.params.risk_reward);
        cleaned.params.max_trades_per_day = Number(cleaned.params.max_trades_per_day);
        cleaned.params.daily_max_loss = Number(cleaned.params.daily_max_loss);

        const updated = store.state.strategies.map((s) =>
            s.id === store.state.selectedStrategyId ? cleaned : s,
        );
        store.state.strategies = updated;
        store.state.draftStrategy = deepClone(cleaned);
        store.state.draftDirty = false;
        store.state.draftErrors = {};
        store.recordAudit(
            "CONFIG_SAVED",
            cleaned.id,
            `Updated ${cleaned.index} (${cleaned.lots} lots, ${cleaned.params.window_minutes}m ORB, SL ${cleaned.params.option_sl_pct}%).`,
        );
        const synced = await syncStrategiesToBackend(updated);
        showToast(
            `Saved configuration for ${cleaned.id}${synced ? " (synced to strategies.json)" : ""}.`,
            "success",
        );
    }

    function handleDiscardDraft() {
        selectStrategyForEdit(store.state.selectedStrategyId);
        showToast("Discarded unsaved configuration changes.", "info");
    }

    async function handleSimulateStrategy(strategyId) {
        store.state.simLoadingId = strategyId;
        try {
            let result;
            if (store.state.apiHealth.connected) {
                result = await ApiAdapter.simulateStrategy(strategyId);
            } else {
                // Deterministic local simulation preview when running offline
                const s = store.state.strategies.find((x) => x.id === strategyId);
                const qty = estimateQuantity(s);
                const base = s.index === "SENSEX" ? 79000 : s.index === "BANKNIFTY" ? 52000 : 24000;
                const cePnl = Math.round(71.5 * qty * 100) / 100;
                const pePnl = Math.round(11.0 * qty * 100) / 100;
                result = {
                    mode: "PAPER_SIMULATION_OFFLINE",
                    strategy_id: s.id,
                    opening_range: { low: base + 20, high: base + 120 },
                    trades_today: 2,
                    realized_pnl: cePnl + pePnl,
                    trade_history: [
                        { option_type: "CE", trading_symbol: `${s.index}26D22${base + 150}CE`, exit_reason: "TARGET_1TO2_HIT", pnl: cePnl },
                        { option_type: "PE", trading_symbol: `${s.index}26D22${base}PE`, exit_reason: "HARD_SQUARE_OFF_1515_IST", pnl: pePnl },
                    ],
                };
            }
            store.state.simResults = { ...store.state.simResults, [strategyId]: result };
            store.recordAudit(
                "PAPER_SIMULATION",
                strategyId,
                `Executed ${result.trades_today} paper trades · Sim PnL ${formatINR(result.realized_pnl)}.`,
            );
            showToast(`Simulation complete for ${strategyId}: ${formatINR(result.realized_pnl)}.`, "success");
        } catch (err) {
            showToast(`Simulation failed: ${err.message}`, "error");
        } finally {
            store.state.simLoadingId = null;
        }
    }

    function openAddStrategyModal() {
        Modal.open({
            title: "Add New Strategy Instance",
            bodyHtml: `
                <div class="field">
                    <label for="newStratId">Strategy Instance ID</label>
                    <input id="newStratId" type="text" placeholder="e.g. orb_finnifty" autocomplete="off">
                    <span class="field-hint">Unique ID using letters, numbers, '-' or '_'</span>
                </div>
                <div class="field">
                    <label for="newStratIndex">Target Index</label>
                    <select id="newStratIndex">
                        ${SUPPORTED_INDICES.map((i) => `<option value="${i}">${i} (std lot ${INDEX_LOT_HINTS[i]})</option>`).join("")}
                    </select>
                </div>
                <div class="field">
                    <label for="newStratLots">Number of Lots</label>
                    <input id="newStratLots" type="number" min="1" max="100" value="1">
                </div>
                <div id="newStratErr" class="field-error"></div>
            `,
            footerHtml: `
                <button type="button" class="btn btn-ghost" data-action="close-modal">Cancel</button>
                <button type="button" class="btn btn-primary" id="confirmAddStratBtn">Create Strategy</button>
            `,
            onMount() {
                document.getElementById("newStratId").focus();
                document.getElementById("confirmAddStratBtn").addEventListener("click", async () => {
                    const id = document.getElementById("newStratId").value.trim();
                    const index = document.getElementById("newStratIndex").value;
                    const lots = Number(document.getElementById("newStratLots").value);
                    const candidate = {
                        ...deepClone(DEFAULT_STRATEGIES[0]),
                        id,
                        index,
                        exchange: index === "SENSEX" ? "BSE" : "NSE",
                        lots,
                        enabled: false,
                    };
                    const check = Validator.validateStrategy(candidate, store.state.strategies);
                    if (!check.valid) {
                        document.getElementById("newStratErr").textContent = Object.values(check.errors)[0];
                        return;
                    }
                    const updated = [...store.state.strategies, candidate];
                    store.state.strategies = updated;
                    selectStrategyForEdit(candidate.id);
                    store.recordAudit("STRATEGY_ADDED", candidate.id, `Added disabled ORB strategy on ${index} (${lots} lot).`);
                    await syncStrategiesToBackend(updated);
                    Modal.close();
                    showToast(`Created strategy '${candidate.id}' (disabled by default).`, "success");
                });
            },
        });
    }

    function openDeleteStrategyModal(strategyId) {
        Modal.open({
            title: `Remove '${strategyId}'?`,
            bodyHtml: `<p class="feature-desc">This removes <code>${esc(strategyId)}</code> from <code>config/strategies.json</code>. Existing CSV logs in <code>data/</code> are preserved.</p>`,
            footerHtml: `
                <button type="button" class="btn btn-ghost" data-action="close-modal">Cancel</button>
                <button type="button" class="btn btn-danger" id="confirmDeleteStratBtn">Remove Strategy</button>
            `,
            onMount() {
                document.getElementById("confirmDeleteStratBtn").addEventListener("click", async () => {
                    const updated = store.state.strategies.filter((s) => s.id !== strategyId);
                    store.state.strategies = updated;
                    selectStrategyForEdit(updated[0]?.id || "");
                    store.recordAudit("STRATEGY_REMOVED", strategyId, "Removed strategy instance from configuration.");
                    await syncStrategiesToBackend(updated);
                    Modal.close();
                    showToast(`Removed strategy '${strategyId}'.`, "warn");
                });
            },
        });
    }

    function openResetModal() {
        Modal.open({
            title: "Reset Portal to Defaults?",
            bodyHtml: `<p class="feature-desc">This restores the default <code>orb_nifty</code> and <code>orb_banknifty</code> configuration, feature flags, and audit log in local storage.</p>`,
            footerHtml: `
                <button type="button" class="btn btn-ghost" data-action="close-modal">Cancel</button>
                <button type="button" class="btn btn-danger" id="confirmResetBtn">Reset to Defaults</button>
            `,
            onMount() {
                document.getElementById("confirmResetBtn").addEventListener("click", async () => {
                    const fresh = StorageAdapter.reset();
                    store.state.ui = fresh.ui;
                    store.state.strategies = fresh.strategies;
                    store.state.featureFlags = fresh.featureFlags;
                    store.state.auditLog = fresh.auditLog;
                    selectStrategyForEdit(fresh.strategies[0].id);
                    await syncStrategiesToBackend(fresh.strategies);
                    Modal.close();
                    showToast("Configuration reset to defaults.", "warn");
                });
            },
        });
    }

    /* ======================================================================
       11. EVENT WIRING (Delegated, Accessible, Zero Inline Handlers)
       ====================================================================== */
    function bindEvents() {
        // Sidebar & mobile bottom bar navigation
        document.querySelectorAll(".nav-item, .mobile-nav-item").forEach((btn) => {
            btn.addEventListener("click", () => {
                store.state.activeView = btn.dataset.view;
                closeMobileSidebar();
                window.scrollTo({ top: 0, behavior: "smooth" });
            });
        });

        // Sidebar collapse (desktop)
        document.getElementById("sidebarCollapseBtn").addEventListener("click", () => {
            store.state.ui = { ...store.state.ui, sidebarCollapsed: !store.state.ui.sidebarCollapsed };
        });

        // Mobile sidebar drawer
        const mobileBtn = document.getElementById("mobileMenuBtn");
        const sidebar = document.getElementById("sidebar");
        const backdrop = document.getElementById("sidebarBackdrop");
        const closeMobileSidebar = () => {
            sidebar.classList.remove("is-mobile-open");
            backdrop.hidden = true;
            mobileBtn.setAttribute("aria-expanded", "false");
        };
        mobileBtn.addEventListener("click", () => {
            const open = !sidebar.classList.contains("is-mobile-open");
            sidebar.classList.toggle("is-mobile-open", open);
            backdrop.hidden = !open;
            mobileBtn.setAttribute("aria-expanded", open ? "true" : "false");
        });
        backdrop.addEventListener("click", closeMobileSidebar);

        // Theme toggle
        document.getElementById("themeToggleBtn").addEventListener("click", () => {
            const nextTheme = store.state.ui.theme === "dark" ? "light" : "dark";
            store.state.ui = { ...store.state.ui, theme: nextTheme };
        });

        // Global search
        document.getElementById("globalSearch").addEventListener("input", (e) => {
            store.state.searchQuery = e.target.value;
        });

        // Sync API button
        document.getElementById("syncApiBtn").addEventListener("click", () => syncFromApi());

        // Dirty banner buttons
        document.getElementById("bannerSaveBtn").addEventListener("click", handleSaveDraft);
        document.getElementById("bannerDiscardBtn").addEventListener("click", handleDiscardDraft);

        // Modal close handlers
        document.getElementById("modalCloseBtn").addEventListener("click", Modal.close);
        document.getElementById("modalOverlay").addEventListener("click", (e) => {
            if (e.target.id === "modalOverlay" || e.target.dataset.action === "close-modal") {
                Modal.close();
            }
        });
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape") {
                Modal.close();
                closeMobileSidebar();
            }
        });

        // JSON file import handler
        document.getElementById("jsonFileInput").addEventListener("change", async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            try {
                const text = await file.text();
                const parsed = JSON.parse(text);
                const check = Validator.validateImportedPayload(parsed);
                if (!check.valid) {
                    showToast(check.message, "error");
                    return;
                }
                store.state.strategies = parsed.strategies;
                selectStrategyForEdit(parsed.strategies[0].id);
                store.recordAudit("JSON_IMPORTED", file.name, `Imported ${parsed.strategies.length} strategy entries.`);
                await syncStrategiesToBackend(parsed.strategies);
                showToast(`Imported ${parsed.strategies.length} strategies from ${file.name}.`, "success");
            } catch (err) {
                showToast(`Invalid JSON file: ${err.message}`, "error");
            }
        });

        // Delegated clicks inside main content
        const main = document.getElementById("mainContent");
        main.addEventListener("click", async (e) => {
            const target = e.target.closest("[data-action]");
            if (!target) return;
            const action = target.dataset.action;

            if (action === "toggle-strategy") await handleToggleStrategy(target.dataset.id);
            else if (action === "toggle-flag") handleToggleFlag(target.dataset.key);
            else if (action === "simulate-strategy") await handleSimulateStrategy(target.dataset.id);
            else if (action === "open-add-strategy") openAddStrategyModal();
            else if (action === "confirm-delete-strategy") openDeleteStrategyModal(target.dataset.id);
            else if (action === "confirm-reset") openResetModal();
            else if (action === "discard-config") handleDiscardDraft();
            else if (action === "goto-view") store.state.activeView = target.dataset.view;
            else if (action === "set-flag-filter") store.state.flagStatusFilter = target.dataset.filter;
            else if (action === "set-config-tab") store.state.selectedConfigTab = target.dataset.tab;
            else if (action === "edit-strategy") {
                selectStrategyForEdit(target.dataset.id);
                store.state.activeView = "config";
                store.state.selectedConfigTab = "strategy";
            } else if (action === "copy-json") {
                const txt = JSON.stringify(StorageAdapter.exportStrategiesPayload(store.state.strategies), null, 2);
                await navigator.clipboard.writeText(txt);
                showToast("Copied strategies.json to clipboard.", "success");
            } else if (action === "download-json") {
                const txt = JSON.stringify(StorageAdapter.exportStrategiesPayload(store.state.strategies), null, 2);
                const blob = new Blob([txt], { type: "application/json" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = "strategies.json";
                a.click();
                URL.revokeObjectURL(url);
                showToast("Downloaded strategies.json.", "success");
            } else if (action === "import-json") {
                document.getElementById("jsonFileInput").click();
            } else if (action === "clear-audit") {
                store.state.auditLog = [];
                showToast("Cleared audit history.", "info");
            }
        });

        // Delegated form inputs & submit in System Configuration
        main.addEventListener("change", (e) => {
            if (e.target.id === "strategySelector") {
                selectStrategyForEdit(e.target.value);
                return;
            }
            if (e.target.closest("#strategyConfigForm")) {
                handleDraftFieldChange(e.target, { rerender: true });
            }
        });

        main.addEventListener("input", (e) => {
            if (e.target.closest("#strategyConfigForm") && e.target.tagName === "INPUT") {
                handleDraftFieldChange(e.target, { rerender: false });
            }
        });

        main.addEventListener("submit", (e) => {
            if (e.target.id === "strategyConfigForm") {
                e.preventDefault();
                handleSaveDraft();
            }
        });
    }

    function handleDraftFieldChange(el, { rerender = true } = {}) {
        if (!el.name || !store.state.draftStrategy) return;
        const draft = deepClone(store.state.draftStrategy);
        if (el.name.startsWith("param.")) {
            const key = el.name.slice(6);
            draft.params[key] = el.type === "number" ? (el.value === "" ? "" : Number(el.value)) : el.value;
        } else {
            draft[el.name] = el.type === "number" ? (el.value === "" ? null : Number(el.value)) : el.value;
            if (el.name === "index") {
                draft.exchange = el.value === "SENSEX" ? "BSE" : "NSE";
            }
        }
        const check = Validator.validateStrategy(draft, store.state.strategies, store.state.selectedStrategyId);
        if (rerender) {
            store.state.draftStrategy = draft;
            store.state.draftDirty = true;
            store.state.draftErrors = check.errors;
            return;
        }
        // Mutate draft without clobbering focused input while typing
        const activeId = el.id;
        const selStart = typeof el.selectionStart === "number" ? el.selectionStart : null;
        store.state.draftStrategy = draft;
        store.state.draftDirty = true;
        store.state.draftErrors = check.errors;
        const nextEl = document.getElementById(activeId);
        if (nextEl) {
            nextEl.focus();
            if (selStart !== null && typeof nextEl.setSelectionRange === "function") {
                try {
                    nextEl.setSelectionRange(selStart, selStart);
                } catch {
                    // Number inputs do not support setSelectionRange in all browsers
                }
            }
        }
    }

    /* ======================================================================
       12. BOOTSTRAP
       ====================================================================== */
    store.subscribe(renderAll);
    bindEvents();
    renderAll(store.state);
    syncFromApi({ silent: true });
})();
