function escapeHtml(str) { if (!str && str !== 0) return ""; return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;"); }
if (!window.escapeHtml) window.escapeHtml = escapeHtml;

// backend/js/agenda.js

// Estilos para las animaciones de carga
if (!document.getElementById('agenda-animations')) {
    const style = document.createElement('style');
    style.id = 'agenda-animations';
    style.innerHTML = `
        @keyframes fadeSlideUp {
            from { opacity: 0; transform: translateY(20px); }
            to { opacity: var(--target-opacity, 1); transform: translateY(0); }
        }
        .animate-new-item {
            animation: fadeSlideUp 0.4s ease-out forwards;
        }
    `;
    document.head.appendChild(style);
}

window.formatAgendaDuration = function(minsRaw) {
    const min = parseInt(minsRaw, 10) || 0;
    if (min <= 0) return '30 min';
    const h = Math.floor(min / 60);
    const m = min % 60;
    if (h > 0 && m > 0) return `${h} h ${m} min`;
    if (h > 0) return h === 1 ? '1 hora' : `${h} horas`;
    return `${m} min`;
};

window.resolveAgendaTurnoDuration = function(t) {
    if (t) {
        const direct = parseInt(t.duracion_minutos || t.duracion || 0, 10);
        if (direct > 0) return direct;
    }
    const lists = [window.servicesList, window.services, window.businessServices];
    for (const list of lists) {
        if (Array.isArray(list)) {
            const match = list.find(s =>
                (t && t.id_servicio && s.id == t.id_servicio) ||
                (s.nombre && (t?.servicio || '').trim().toLowerCase() === s.nombre.trim().toLowerCase())
            );
            if (match) {
                const md = parseInt(match.duracion || match.duracion_minutos || 0, 10);
                if (md > 0) return md;
            }
        }
    }
    return 30;
};

window.getAgendaServiceIcon = function(t) {
    if (t && t.servicio_icono && t.servicio_icono.trim() !== '') {
        return t.servicio_icono.trim();
    }
    if (window.servicesList && Array.isArray(window.servicesList)) {
        const match = window.servicesList.find(s => 
            (t && t.id_servicio && s.id == t.id_servicio) || 
            (s.nombre && (t.servicio || '').trim().toLowerCase() === s.nombre.trim().toLowerCase())
        );
        if (match && match.icono && match.icono.trim() !== '') {
            return match.icono.trim();
        }
    }
    return 'event_available';
};

window.agendaSameProf = function(a, b) {
    if (!a || !b) return false;
    if (typeof window.isSameProf === 'function') return window.isSameProf(a, b);
    return String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
};

window.cargarAgenda = function(force = false) {
    if (force) window.agendaLastDataString = null;
    
    // Auto-refresco de la agenda en segundo plano cada 30 segundos
    if (!window.agendaPollingInterval) {
        window.agendaPollingInterval = setInterval(() => window.cargarAgenda(false), 30000);
    }

    const slugParam = (typeof window.negocioSlug !== 'undefined' && window.negocioSlug) ? `?n=${encodeURIComponent(window.negocioSlug)}` : '';

    const fetchServicesPromise = (!window.services || window.services.length === 0 || !window.servicesList || force)
        ? fetch('backend/gestionar_servicios.php' + slugParam)
            .then(r => r.json())
            .then(svcs => {
                if (Array.isArray(svcs)) {
                    window.servicesList = svcs;
                    window.services = svcs;
                }
            })
            .catch(() => {})
        : Promise.resolve();

    const fetchTeamPromise = (!Array.isArray(window.agendaTeamProfs) || force)
        ? fetch('backend/gestionar_profesionales.php' + slugParam)
            .then(r => r.json())
            .then(teamRes => {
                const rawList = Array.isArray(teamRes)
                    ? teamRes
                    : (Array.isArray(teamRes?.data)
                        ? teamRes.data
                        : (Array.isArray(teamRes?.profesionales) ? teamRes.profesionales : []));
                window.agendaTeamProfs = rawList;
            })
            .catch(() => {})
        : Promise.resolve();

    const fetchPerfilPromise = (!window.currentUserData)
        ? fetch('backend/perfil.php')
            .then(r => r.json())
            .then(pRes => {
                if (pRes && pRes.success && pRes.user) {
                    window.currentUserData = pRes.user;
                }
            })
            .catch(() => {})
        : Promise.resolve();

    const fetchConfig = typeof window.configData === 'undefined'
        ? fetch('backend/guardar_web.php').then(res => res.json()).then(conf => { 
            window.configData = conf; 
            if (conf) {
                if (conf.usar_fondo_degrade == 1 || conf.usar_fondo_degrade === '1' || conf.usar_fondo_degrade === true) {
                    document.body.setAttribute('data-degrade', '1');
                    document.body.classList.add('calendar-degrade-active');
                } else {
                    document.body.removeAttribute('data-degrade');
                    document.body.classList.remove('calendar-degrade-active');
                }
            }
        }).catch(() => {})
        : Promise.resolve();

    Promise.all([fetchConfig, fetchServicesPromise, fetchTeamPromise, fetchPerfilPromise]).finally(() => {
        fetch('backend/obtener_agenda.php')
        .then(res => res.json())
        .then(data => {
            if (data && data.error) {
                console.error('⚠️ [Error al cargar agenda] No se pudo volver a cargar la información. Motivo:', data.error);
                if (data.error.toLowerCase().includes('inicia sesión') || data.error.toLowerCase().includes('autorizado') || data.error.toLowerCase().includes('sesión expirada')) {
                    window.location.href = 'login.html';
                } else {
                    if(typeof window.showToast === 'function') window.showToast(data.error, 'error');
                }
                return;
            }
            if (!Array.isArray(data)) return;

            // Evitar parpadeos salvo que se fuerce la recarga
            const newDataString = JSON.stringify(data);
            if (!force && window.agendaLastDataString === newDataString) return;
            window.agendaLastDataString = newDataString;

            window.agendaData = data;

            const currentSearch = document.getElementById('agendaSearchInput')
                ? document.getElementById('agendaSearchInput').value
                : (document.getElementById('agendaSearchInputMobile')?.value || '');
            window.renderAgendaTurnos(data, currentSearch, window.currentAgendaProfTerm || '');
        })
        .catch(err => console.error(err));
    });
};

function setupAgendaSearchListeners() {
    const desktopInput = document.getElementById('agendaSearchInput');
    const mobileInput = document.getElementById('agendaSearchInputMobile');

    const handleSearchInput = (val) => {
        if (desktopInput && desktopInput.value !== val) desktopInput.value = val;
        if (mobileInput && mobileInput.value !== val) mobileInput.value = val;
        window.renderAgendaTurnos(window.agendaData || [], val, window.currentAgendaProfTerm || '');
    };

    if (desktopInput && !desktopInput.dataset.bound) {
        desktopInput.dataset.bound = 'true';
        desktopInput.addEventListener('input', (e) => handleSearchInput(e.target.value));
    }
    if (mobileInput && !mobileInput.dataset.bound) {
        mobileInput.dataset.bound = 'true';
        mobileInput.addEventListener('input', (e) => handleSearchInput(e.target.value));
    }
}

if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setupAgendaSearchListeners();
} else {
    document.addEventListener('DOMContentLoaded', setupAgendaSearchListeners);
}

// ===== ESTADO Y CONTROLADORES DE AGENDA VIRTUAL ESTILO iOS =====
function iosAgendaLocalDateStr(d) {
    const dt = d instanceof Date ? d : new Date();
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const day = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

if (typeof window.iosAgendaSelectedDate === 'undefined') {
    window.iosAgendaSelectedDate = iosAgendaLocalDateStr(new Date());
}
if (typeof window.iosAgendaWeekAnchor === 'undefined') {
    const nowInit = new Date();
    window.iosAgendaWeekAnchor = new Date(nowInit.getFullYear(), nowInit.getMonth(), nowInit.getDate());
}
if (typeof window.iosAgendaDisplayMode === 'undefined') {
    window.iosAgendaDisplayMode = 'timeline';
}

window.iosAgendaGetServiceColor = function(t) {
    if (!t) return '#0ea5e9';
    if (t.estado === 'pendiente') return '#f59e0b';
    const svcName = String(t.servicio || '').trim().toLowerCase();
    if (svcName && Array.isArray(window.services)) {
        const matched = window.services.find(s => String(s.nombre || '').trim().toLowerCase() === svcName);
        if (matched && matched.color && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(matched.color).trim())) {
            return String(matched.color).trim();
        }
    }
    const palette = ['#0d9488', '#6366f1', '#ec4899', '#0284c7', '#8b5cf6', '#10b981'];
    let hash = 0;
    const seed = svcName || String(t.profesional || t.id || '0');
    for (let k = 0; k < seed.length; k++) hash = ((hash << 5) - hash) + seed.charCodeAt(k);
    return palette[Math.abs(hash) % palette.length];
};

window.selectIosAgendaDate = function(dateStr) {
    window.iosAgendaSelectedDate = dateStr;
    if (dateStr) {
        const parts = dateStr.split('-').map(Number);
        if (parts.length === 3) {
            window.iosAgendaWeekAnchor = new Date(parts[0], parts[1] - 1, parts[2]);
        }
    }
    if (typeof switchAgendaTab === 'function' && window.activeAgendaTab && window.activeAgendaTab !== 'proximos') {
        switchAgendaTab('proximos');
    }
    const searchVal = document.getElementById('agendaSearchInput')?.value || document.getElementById('agendaSearchInputMobile')?.value || '';
    window.renderAgendaTurnos(window.agendaData || [], searchVal, window.currentAgendaProfTerm || '');
};

window.clearIosAgendaDateFilter = function() {
    window.iosAgendaSelectedDate = null;
    if (typeof switchAgendaTab === 'function' && window.activeAgendaTab && window.activeAgendaTab !== 'proximos') {
        switchAgendaTab('proximos');
    }
    const searchVal = document.getElementById('agendaSearchInput')?.value || document.getElementById('agendaSearchInputMobile')?.value || '';
    window.renderAgendaTurnos(window.agendaData || [], searchVal, window.currentAgendaProfTerm || '');
};

window.goToIosAgendaToday = function() {
    const now = new Date();
    const todayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    window.iosAgendaWeekAnchor = todayDate;
    window.selectIosAgendaDate(iosAgendaLocalDateStr(todayDate));
};

window.shiftIosAgendaWeek = function(deltaDays) {
    const base = window.iosAgendaWeekAnchor instanceof Date ? new Date(window.iosAgendaWeekAnchor) : new Date();
    base.setDate(base.getDate() + deltaDays);
    window.iosAgendaWeekAnchor = base;
    const searchVal = document.getElementById('agendaSearchInput')?.value || document.getElementById('agendaSearchInputMobile')?.value || '';
    window.renderAgendaTurnos(window.agendaData || [], searchVal, window.currentAgendaProfTerm || '');
};

window.toggleIosAgendaDisplayMode = function() {
    window.iosAgendaDisplayMode = (window.iosAgendaDisplayMode === 'timeline') ? 'cards' : 'timeline';
    if (!window.iosAgendaSelectedDate && window.iosAgendaDisplayMode === 'timeline') {
        window.iosAgendaSelectedDate = iosAgendaLocalDateStr(new Date());
    }
    const searchVal = document.getElementById('agendaSearchInput')?.value || document.getElementById('agendaSearchInputMobile')?.value || '';
    window.renderAgendaTurnos(window.agendaData || [], searchVal, window.currentAgendaProfTerm || '');
};

function renderIosAgendaWeekStrip(confirmadosAll, pendientesAll) {
    const strip = document.getElementById('iosAgendaWeekStrip');
    if (!strip) return;

    const anchor = window.iosAgendaWeekAnchor instanceof Date ? new Date(window.iosAgendaWeekAnchor) : new Date();
    anchor.setHours(0, 0, 0, 0);
    const dayOfWeek = anchor.getDay();
    const diffToMon = (dayOfWeek === 0 ? -6 : 1 - dayOfWeek);
    const weekStart = new Date(anchor);
    weekStart.setDate(anchor.getDate() + diffToMon);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStr = iosAgendaLocalDateStr(today);

    const midWeek = new Date(weekStart);
    midWeek.setDate(weekStart.getDate() + 3);
    const yearEl = document.getElementById('iosAgendaYear');
    const monthEl = document.getElementById('iosAgendaMonthTitle');
    if (yearEl) yearEl.textContent = String(midWeek.getFullYear());
    if (monthEl) monthEl.textContent = new Intl.DateTimeFormat('es-ES', { month: 'long' }).format(midWeek);

    const confByDate = {};
    (confirmadosAll || []).forEach(t => {
        if (!t || !t.fecha) return;
        confByDate[t.fecha] = (confByDate[t.fecha] || 0) + 1;
    });
    const pendByDate = {};
    (pendientesAll || []).forEach(t => {
        if (!t || !t.fecha) return;
        pendByDate[t.fecha] = (pendByDate[t.fecha] || 0) + 1;
    });

    const dayLetters = ['LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB', 'DOM'];
    strip.innerHTML = '';
    let weekTotal = 0;

    for (let i = 0; i < 7; i++) {
        const d = new Date(weekStart);
        d.setDate(weekStart.getDate() + i);
        const ds = iosAgendaLocalDateStr(d);
        const isToday = ds === todayStr;
        const isSelected = window.iosAgendaSelectedDate === ds;
        const cCount = confByDate[ds] || 0;
        const pCount = pendByDate[ds] || 0;
        weekTotal += cCount;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'flex flex-col items-center justify-center gap-1.5 py-2 px-1 sm:py-2.5 sm:px-2 rounded-xl border transition-all duration-150 cursor-pointer w-full min-w-0';

        const accentVar = isToday ? 'var(--color-primario, #D11149)' : 'var(--color-secundario, #fc8712)';
        if (isSelected) {
            btn.style.backgroundColor = `color-mix(in srgb, ${accentVar} 9%, #ffffff)`;
            btn.style.borderColor = accentVar;
        } else {
            btn.classList.add('bg-white', 'border-slate-200/80', 'hover:bg-slate-50', 'hover:border-slate-300');
        }

        let numStyle = '';
        let numExtraClass = 'text-slate-800';
        if (isSelected) {
            numStyle = `background-color: ${accentVar}; color: #ffffff !important; box-shadow: 0 4px 10px -2px color-mix(in srgb, ${accentVar} 45%, transparent);`;
            numExtraClass = '';
        } else if (isToday) {
            numStyle = `background-color: var(--color-primario, #D11149); color: #ffffff !important;`;
            numExtraClass = '';
        }

        let dotsHtml = '<div class="flex items-center justify-center gap-1 h-2">';
        if (cCount > 0) dotsHtml += `<span class="w-1.5 h-1.5 rounded-full bg-emerald-500" title="${cCount} confirmado(s)"></span>`;
        if (pCount > 0) dotsHtml += `<span class="w-1.5 h-1.5 rounded-full bg-amber-400" title="${pCount} pendiente(s)"></span>`;
        dotsHtml += '</div>';

        const dayLabelClass = isToday ? 'text-[var(--color-primario,#D11149)] font-extrabold' : (isSelected ? 'text-slate-700 font-extrabold' : 'text-slate-400 font-bold');
        btn.innerHTML = `
            <span class="text-[10px] sm:text-[11px] tracking-wider uppercase ${dayLabelClass}">${dayLetters[i]}</span>
            <span class="w-8 h-8 sm:w-9 sm:h-9 rounded-full inline-flex items-center justify-center text-sm sm:text-base font-extrabold leading-none ${numExtraClass}" style="${numStyle}">${d.getDate()}</span>
            ${dotsHtml}
        `;
        btn.addEventListener('click', () => window.selectIosAgendaDate(ds));
        strip.appendChild(btn);
    }

    const weekCountEl = document.getElementById('iosAgendaWeekCount');
    if (weekCountEl) {
        weekCountEl.textContent = `${weekTotal} ${weekTotal === 1 ? 'turno' : 'turnos'} esta sem.`;
    }

    const allDaysBtn = document.getElementById('iosAgendaAllDaysBtn');
    if (allDaysBtn) {
        if (!window.iosAgendaSelectedDate) {
            allDaysBtn.className = 'px-3 h-7 rounded-full bg-white text-slate-900 shadow-2xs text-xs font-extrabold transition-all cursor-pointer';
        } else {
            allDaysBtn.className = 'px-3 h-7 rounded-full hover:bg-white text-xs font-extrabold text-slate-600 transition-all cursor-pointer';
        }
    }

    const modeBtn = document.getElementById('iosAgendaModeBtn');
    const modeIcon = document.getElementById('iosAgendaModeIcon');
    const modeText = document.getElementById('iosAgendaModeText');
    if (modeBtn) {
        modeBtn.style.display = window.iosAgendaSelectedDate ? 'inline-flex' : 'none';
        if (modeIcon) modeIcon.textContent = window.iosAgendaDisplayMode === 'timeline' ? 'view_agenda' : 'schedule';
        if (modeText) modeText.textContent = window.iosAgendaDisplayMode === 'timeline' ? 'Tarjetas' : 'Horario';
    }

    const bannerEl = document.getElementById('iosAgendaSelectedDayBanner');
    if (bannerEl) {
        if (window.iosAgendaSelectedDate) {
            const [yy, mm, dd] = window.iosAgendaSelectedDate.split('-').map(Number);
            const selObj = new Date(yy, mm - 1, dd);
            const formatted = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' }).format(selObj);
            const dayCount = confByDate[window.iosAgendaSelectedDate] || 0;
            const esHoy = window.iosAgendaSelectedDate === todayStr;
            bannerEl.innerHTML = `${esHoy ? '<span class="text-primary mr-1">Hoy ·</span>' : ''}${formatted} <span class="ml-1.5 text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">${dayCount} ${dayCount === 1 ? 'turno' : 'turnos'}</span>`;
        } else {
            bannerEl.innerHTML = `Todos los próximos turnos confirmados`;
        }
    }
}

function renderIosAgendaTimeline(container, dateStr, dayTurnos) {
    if (!container) return;
    const HOUR_HEIGHT = 116;
    const fmtMins = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

    if (!dayTurnos || dayTurnos.length === 0) {
        container.innerHTML = `
            <div class="p-8 text-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70">
                <span class="material-symbols-outlined text-4xl text-slate-300 mb-2 block">event_available</span>
                <p class="text-sm font-bold text-slate-600 mb-1">No hay turnos confirmados para este día</p>
                <p class="text-xs text-slate-400 mb-4">Podés elegir otro día en la tira semanal o ver todos tus próximos turnos.</p>
                <button type="button" onclick="window.clearIosAgendaDateFilter()" class="px-4 py-2 rounded-full bg-primary text-white text-xs font-extrabold shadow-xs hover:opacity-95 transition-all cursor-pointer">
                    Ver todos los próximos
                </button>
            </div>
        `;
        return;
    }

    const parsed = dayTurnos.map(t => {
        const parts = String(t.hora || '09:00').substring(0, 5).split(':').map(Number);
        const startMins = ((parts[0] || 0) * 60) + (parts[1] || 0);
        const dur = Math.max(15, window.resolveAgendaTurnoDuration(t));
        return { t, startMins, endMins: startMins + dur, dur };
    }).sort((a, b) => a.startMins - b.startMins || b.dur - a.dur);

    let minHour = Math.max(0, Math.min(9, Math.floor(parsed[0].startMins / 60)));
    let maxHour = Math.min(24, Math.max(19, Math.ceil(parsed[parsed.length - 1].endMins / 60)));
    parsed.forEach(p => {
        minHour = Math.min(minHour, Math.floor(p.startMins / 60));
        maxHour = Math.max(maxHour, Math.ceil(p.endMins / 60));
    });
    if (maxHour <= minHour) maxHour = Math.min(24, minHour + 8);

    const totalHours = maxHour - minHour;
    const totalHeight = totalHours * HOUR_HEIGHT;

    const scrollWrap = document.createElement('div');
    scrollWrap.className = 'ios-agenda-scroll relative max-h-[580px] overflow-y-auto overscroll-contain pt-3 pb-4 pr-1';
    const grid = document.createElement('div');
    grid.className = 'relative w-full';
    grid.style.height = `${totalHeight + 16}px`;

    for (let h = minHour; h < maxHour; h++) {
        const topPx = (h - minHour) * HOUR_HEIGHT;
        const row = document.createElement('div');
        row.className = 'absolute inset-x-0 flex items-start pointer-events-none';
        row.style.top = `${topPx}px`;
        row.style.height = `${HOUR_HEIGHT}px`;
        row.innerHTML = `
            <div class="w-12 shrink-0 pr-2.5 -mt-2 text-right text-[11px] font-semibold text-slate-400 tabular-nums select-none leading-none">${String(h).padStart(2, '0')}:00</div>
            <div class="flex-1 h-full border-t border-slate-100 relative">
                <div class="absolute inset-x-0 top-1/2 border-t border-dashed border-slate-100/75"></div>
            </div>
        `;
        grid.appendChild(row);
    }

    const endRow = document.createElement('div');
    endRow.className = 'absolute inset-x-0 flex items-start pointer-events-none';
    endRow.style.top = `${totalHeight}px`;
    endRow.innerHTML = `
        <div class="w-12 shrink-0 pr-2.5 -mt-2 text-right text-[11px] font-semibold text-slate-400 tabular-nums select-none leading-none">${String(maxHour % 24).padStart(2, '0')}:00</div>
        <div class="flex-1 border-t border-slate-100"></div>
    `;
    grid.appendChild(endRow);

    // Agrupar solapamientos en columnas
    const clusters = [];
    parsed.forEach(item => {
        let placed = false;
        for (const c of clusters) {
            if (c.maxEnd > item.startMins) {
                c.items.push(item);
                c.maxEnd = Math.max(c.maxEnd, item.endMins);
                placed = true;
                break;
            }
        }
        if (!placed) clusters.push({ items: [item], maxEnd: item.endMins });
    });

    const eventsLayer = document.createElement('div');
    eventsLayer.className = 'absolute top-0 bottom-0 right-0 pointer-events-none z-10';
    eventsLayer.style.left = '52px';

    clusters.forEach(cluster => {
        const colEnds = [];
        cluster.items.forEach(item => {
            let colIdx = colEnds.findIndex(endT => endT <= item.startMins);
            if (colIdx === -1) {
                colIdx = colEnds.length;
                colEnds.push(item.endMins);
            } else {
                colEnds[colIdx] = item.endMins;
            }
            item._col = colIdx;
        });
        const totalCols = Math.max(1, colEnds.length);

        cluster.items.forEach(item => {
            const { t, startMins, endMins } = item;
            const topPx = ((startMins - minHour * 60) / 60) * HOUR_HEIGHT;
            const heightPx = Math.max(88, ((endMins - startMins) / 60) * HOUR_HEIGHT - 4);
            const widthPct = 100 / totalCols;
            const leftPct = item._col * widthPct;

            const accent = window.iosAgendaGetServiceColor(t);
            const nombre = escapeHtml(t.cliente_nombre || ((t.nombre || '') + ' ' + (t.apellido || '')).trim() || 'Sin Nombre');
            const servicio = escapeHtml(t.servicio || '');
            const prof = t.profesional && t.profesional !== 'Cualquiera (Sin preferencia)' ? escapeHtml(t.profesional) : '';
            const isAttended = typeof window.isTurnoAsistido === 'function' ? window.isTurnoAsistido(t) : (parseInt(t.asistio) === 1 || t.asistio === 'si' || t.asistio === true);

            const card = document.createElement('div');
            card.id = `turno-${t.id}`;
            card.className = 'pointer-events-auto absolute rounded-2xl px-2.5 sm:px-3.5 py-2 sm:py-2.5 overflow-hidden cursor-pointer transition-all hover:shadow-md flex flex-col justify-between gap-1';
            card.style.top = `${topPx + 2}px`;
            card.style.height = `${heightPx}px`;
            card.style.left = `calc(${leftPct}% + 2px)`;
            card.style.width = `calc(${widthPct}% - 4px)`;
            card.style.backgroundColor = `color-mix(in srgb, ${accent} 10%, #ffffff)`;
            card.style.border = `1px solid color-mix(in srgb, ${accent} 25%, transparent)`;
            card.style.borderLeft = `4px solid ${accent}`;
            card.onclick = (e) => {
                if (!e.target.closest('button') && typeof window.openEditTurnoModal === 'function') {
                    window.openEditTurnoModal(t.id);
                }
            };

            card.innerHTML = `
                <!-- Fila 1: Horario en una sola línea + Profesional + Asistencia -->
                <div class="flex items-center justify-between gap-2 min-w-0">
                    <div class="flex items-center gap-1.5 min-w-0">
                        <span class="inline-flex items-center gap-1 text-xs font-extrabold whitespace-nowrap shrink-0 tabular-nums" style="color: ${accent};">
                            <span class="material-symbols-outlined text-[14px]">schedule</span>
                            ${fmtMins(startMins)} – ${fmtMins(endMins)} <span class="opacity-80 font-bold">(${window.formatAgendaDuration(endMins - startMins)})</span>
                        </span>
                        ${prof ? `<span class="text-[11px] font-bold text-slate-600 bg-white/80 px-2 py-0.5 rounded-full border border-slate-200/70 truncate">${prof}</span>` : ''}
                    </div>
                    <button type="button" onclick="event.stopPropagation(); window.toggleAsistenciaTurno('${t.id}', ${isAttended ? 0 : 1})"
                        class="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border whitespace-nowrap shrink-0 transition-all cursor-pointer ${isAttended ? 'bg-emerald-100 text-emerald-800 border-emerald-300' : 'bg-white/90 text-slate-600 border-slate-200 hover:bg-emerald-50 hover:text-emerald-700'}"
                        title="${isAttended ? 'Asistencia registrada' : 'Marcar asistencia'}">
                        ${isAttended ? '✓ Asistió' : '¿Asistió?'}
                    </button>
                </div>

                <!-- Fila 2: Nombre y Servicio con ancho completo + Acciones discretas a la derecha -->
                <div class="flex items-end justify-between gap-2 min-w-0">
                    <div class="min-w-0 flex-1">
                        <p class="text-sm font-extrabold text-slate-900 truncate leading-snug">${nombre}</p>
                        ${servicio ? `<p class="text-xs font-semibold text-slate-600 truncate leading-snug">${servicio}</p>` : ''}
                    </div>
                    <div class="flex items-center gap-1 shrink-0">
                        <button type="button" onclick="event.stopPropagation(); window.recordatorioWhatsApp('${t.id}')"
                            class="w-7 h-7 rounded-lg bg-white/95 hover:bg-blue-50 text-blue-600 border border-slate-200/80 flex items-center justify-center transition-colors cursor-pointer"
                            title="Enviar recordatorio">
                            <span class="material-symbols-outlined text-[15px]">notifications_active</span>
                        </button>
                        <button type="button" onclick="event.stopPropagation(); window.contactarWhatsApp('${t.id}')"
                            class="w-7 h-7 rounded-lg bg-white/95 hover:bg-emerald-50 text-emerald-600 border border-slate-200/80 flex items-center justify-center transition-colors cursor-pointer"
                            title="Enviar WhatsApp">
                            <span class="material-symbols-outlined text-[15px]">chat</span>
                        </button>
                        <button type="button" onclick="event.stopPropagation(); window.cancelarTurnoAdmin('${t.id}')"
                            class="w-7 h-7 rounded-lg bg-white/95 hover:bg-red-50 text-red-500 border border-slate-200/80 flex items-center justify-center transition-colors cursor-pointer"
                            title="Cancelar turno">
                            <span class="material-symbols-outlined text-[15px]">close</span>
                        </button>
                    </div>
                </div>
            `;
            eventsLayer.appendChild(card);
        });
    });

    grid.appendChild(eventsLayer);

    // Línea de hora actual si es Hoy
    if (dateStr === iosAgendaLocalDateStr(new Date())) {
        const now = new Date();
        const nowMins = now.getHours() * 60 + now.getMinutes();
        if (nowMins >= minHour * 60 && nowMins <= maxHour * 60) {
            const topNow = ((nowMins - minHour * 60) / 60) * HOUR_HEIGHT;
            const nowLine = document.createElement('div');
            nowLine.className = 'absolute inset-x-0 pointer-events-none flex items-center z-20';
            nowLine.style.top = `${topNow}px`;
            nowLine.innerHTML = `
                <span class="w-12 pr-1.5 text-right text-[10px] font-black text-[var(--color-primario,#D11149)] tabular-nums">${fmtMins(nowMins)}</span>
                <span class="w-2.5 h-2.5 rounded-full bg-[var(--color-primario,#D11149)] -ml-1 shrink-0"></span>
                <div class="flex-1 h-[2px] bg-[var(--color-primario,#D11149)]"></div>
            `;
            grid.appendChild(nowLine);
        }
    }

    scrollWrap.appendChild(grid);
    container.innerHTML = '';
    container.appendChild(scrollWrap);

    const targetMins = Math.max(minHour * 60, parsed[0].startMins - 45);
    scrollWrap.scrollTop = Math.max(0, ((targetMins - minHour * 60) / 60) * HOUR_HEIGHT);
}

window.renderAgendaTurnos = function(data, searchTerm = '', profTerm = '') {
    setupAgendaSearchListeners();
    var listPend = document.getElementById('lista-pendientes');

    // La Agenda Virtual gestiona turnos individuales clásicos.
    function esTurnoDeClase(t) {
        if (!t) return false;
        return (t.tipo_servicio === 'alumnos') || 
               (parseInt(t.cupo_maximo) > 1) || 
               (t.metodo_pago === 'Pase de Alumno');
    }

    const tieneClasesEnNegocio = Array.isArray(data) && data.some(esTurnoDeClase);
    const turnosClasicos = Array.isArray(data) ? data.filter(t => !esTurnoDeClase(t)) : [];

    // --- POBLAR TABS DE PROFESIONALES (CARPETAS) ---
    let profFilterContainer = document.getElementById('profesionalesAgendaTabs');
    
    if (profFilterContainer) {
        const userPerms = (window.currentUserData && window.currentUserData.permisos) || {};
        const canVerAgendaOtros = userPerms.ver_agenda_otros !== undefined ? (parseInt(userPerms.ver_agenda_otros) === 1 || userPerms.ver_agenda_otros === true) : false;
        if (window.currentUserData && window.currentUserData.rol_en_local === 'profesional' && !canVerAgendaOtros) {
            profFilterContainer.classList.add('hidden');
            profFilterContainer.classList.remove('flex');
        } else {
            const invalidProfNames = ['', 'cualquiera', 'cualquiera (sin preferencia)', 'todos', 'sin asignar', 'agendatina demo', 'agendatina'];
            const isValidProfName = (n) => {
                const s = String(n || '').trim();
                return s !== '' && !invalidProfNames.includes(s.toLowerCase());
            };

            const teamActiveNames = (Array.isArray(window.agendaTeamProfs) ? window.agendaTeamProfs : [])
                .map(p => (typeof p === 'string' ? p : (p.nombre_completo || p.nombre || '')).trim())
                .filter(isValidProfName);

            const candidateSources = [
                ...teamActiveNames,
                ...(Array.isArray(window.services) ? window.services.map(s => s.profesional) : []).filter(isValidProfName),
                ...turnosClasicos.map(t => t.profesional).filter(isValidProfName)
            ];

            const uniqueProfs = [];
            candidateSources.forEach(rawName => {
                const cleanName = String(rawName).trim();
                if (!isValidProfName(cleanName)) return;

                // Si contamos con la nómina activa del equipo, filtrar cualquier profesional viejo eliminado
                if (teamActiveNames.length > 0 && !teamActiveNames.some(tp => window.agendaSameProf(tp, cleanName))) {
                    return;
                }
                const canonical = teamActiveNames.find(tp => window.agendaSameProf(tp, cleanName)) || cleanName;
                if (!uniqueProfs.some(u => window.agendaSameProf(u, canonical))) {
                    uniqueProfs.push(canonical);
                }
            });
            uniqueProfs.sort((a, b) => a.localeCompare(b, 'es'));

            if (uniqueProfs.length > 0) {
                const displayMap = typeof window.formatProfDisplayNames === 'function' ? window.formatProfDisplayNames(uniqueProfs) : {};
                profFilterContainer.classList.remove('hidden');
                profFilterContainer.classList.add('flex');
                let profTabsHtml = `<div class="flex overflow-x-auto gap-3 pb-2 w-full snap-x pt-1 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">`;
                let activeAll = profTerm === '' ? 'bg-primary text-white shadow-md ring-2 ring-primary/30 ring-offset-2' : 'bg-white text-slate-600 hover:bg-slate-50 border border-slate-200';
                profTabsHtml += `<button onclick="window.setAgendaProfFilter('')" class="snap-start shrink-0 px-5 py-2.5 rounded-xl text-sm font-bold transition-all flex items-center gap-2 ${activeAll}"><span class="material-symbols-outlined text-[18px]">groups</span> Todos los turnos</button>`;
                const now = new Date();
                uniqueProfs.forEach(p => {
                    const count = turnosClasicos.filter(t => {
                        if (!window.agendaSameProf(t.profesional, p) || t.estado !== 'confirmado') return false;
                        const tDate = new Date(t.fecha.replace(/-/g, '/') + ' ' + t.hora);
                        return tDate >= now;
                    }).length;
                    const countBadge = count > 0 ? `<span class="bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-md text-xs font-black ml-1 shadow-sm" title="${count} turnos próximos confirmados">${count}</span>` : '';
                    const isActive = window.agendaSameProf(profTerm, p) ? 'bg-primary text-white shadow-md ring-2 ring-primary/30 ring-offset-2' : 'bg-white text-slate-600 hover:bg-slate-50 border border-slate-200';
                    const iconColor = window.agendaSameProf(profTerm, p) ? 'text-white' : 'text-primary';
                    const displayLabel = escapeHtml(displayMap[p] || p);
                    profTabsHtml += `<button onclick="window.setAgendaProfFilter('${escapeHtml(p).replace(/'/g, "\\'")}')" class="snap-start shrink-0 px-5 py-2.5 rounded-xl text-sm font-bold transition-all flex items-center gap-2 ${isActive}"><span class="material-symbols-outlined text-[18px] ${iconColor}">person</span> ${displayLabel} ${countBadge}</button>`;
                });
                profTabsHtml += `</div>`;
                if (profFilterContainer.innerHTML !== profTabsHtml) profFilterContainer.innerHTML = profTabsHtml;
            } else {
                profFilterContainer.classList.add('hidden');
                profFilterContainer.classList.remove('flex');
            }
        }
    }

    // Mostrar banner informativo si el establecimiento tiene clases con cupos (ubicado en el contenido principal, nunca en el navbar)
    let bannerClases = document.getElementById('bannerAvisoClasesAgenda');
    if (!bannerClases) {
        const mainContainer = document.getElementById('agendaMainContent') || document.querySelector('body > div.max-w-7xl') || document.querySelector('main');
        if (mainContainer) {
            bannerClases = document.createElement('div');
            bannerClases.id = 'bannerAvisoClasesAgenda';
            mainContainer.insertBefore(bannerClases, mainContainer.firstChild);
        }
    }
    if (bannerClases) {
        if (tieneClasesEnNegocio) {
            bannerClases.className = 'mb-6 bg-gradient-to-r from-orange-50 via-amber-50/60 to-white border border-orange-200/90 rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm';
            bannerClases.innerHTML = `
                <div class="flex items-center gap-3.5">
                    <div class="w-12 h-12 rounded-2xl bg-gradient-to-tr from-orange-500 to-amber-400 text-white flex items-center justify-center font-bold shrink-0 shadow-md shadow-orange-500/20">
                        <span class="material-symbols-outlined text-[26px]">calendar_view_week</span>
                    </div>
                    <div>
                        <div class="flex items-center gap-2 mb-0.5">
                            <span class="text-[10px] font-black uppercase tracking-wider text-orange-700 bg-orange-100/90 border border-orange-200/80 px-2 py-0.5 rounded-md">Módulo Clases</span>
                            <p class="text-xs sm:text-sm font-black text-slate-900">Tenés clases con cupos y alumnos inscriptos</p>
                        </div>
                        <p class="text-xs text-slate-500 font-medium leading-relaxed">Para ver las grillas semanales por servicio, ocupación y tomar asistencia, ingresá a Clases y Cupos.</p>
                    </div>
                </div>
                <a href="clientes.html" class="px-5 py-3 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-extrabold text-xs rounded-2xl shadow-md shadow-orange-500/20 transition-all flex items-center justify-center gap-2 shrink-0 self-start sm:self-center cursor-pointer hover:scale-[1.02] active:scale-95">
                    <span>Ir a Clases y Cupos</span>
                    <span class="material-symbols-outlined text-[16px]">arrow_forward</span>
                </a>
            `;
        } else {
            bannerClases.className = 'hidden';
            bannerClases.innerHTML = '';
        }
    }

    let pendientes = turnosClasicos.filter(t => t.estado === 'pendiente');
    let confirmados = turnosClasicos.filter(t => t.estado === 'confirmado');
    let eliminados = turnosClasicos.filter(t => t.estado === 'eliminado' || t.estado === 'cancelado');

    // Actualizar KPIs de cabecera en vivo (fecha local; Turnos de Hoy = solo confirmados de hoy)
    const todayStr = iosAgendaLocalDateStr(new Date());
    const turnosHoy = turnosClasicos.filter(t => t.fecha === todayStr && t.estado === 'confirmado').length;
    const asistidosCount = turnosClasicos.filter(t => typeof window.isTurnoAsistido === 'function' ? window.isTurnoAsistido(t) : (parseInt(t.asistio) === 1)).length;
    
    if (document.getElementById('kpiTurnosHoy')) document.getElementById('kpiTurnosHoy').textContent = turnosHoy;
    if (document.getElementById('kpiPorConfirmar')) document.getElementById('kpiPorConfirmar').textContent = pendientes.length;
    if (document.getElementById('kpiProximos')) document.getElementById('kpiProximos').textContent = confirmados.length;
    if (document.getElementById('kpiAsistidos')) document.getElementById('kpiAsistidos').textContent = asistidosCount;
    
    if (searchTerm || profTerm) {
        const term = (searchTerm || '').toLowerCase();
        const filterFn = t => {
            let matchSearch = true;
            if (term) matchSearch = (t.cliente_nombre && t.cliente_nombre.toLowerCase().includes(term)) || (t.nombre && t.nombre.toLowerCase().includes(term)) || (t.apellido && t.apellido.toLowerCase().includes(term)) || (t.cliente_celular && t.cliente_celular.includes(term)) || (t.celular && t.celular.includes(term)) || (t.servicio && t.servicio.toLowerCase().includes(term));
            
            let matchProf = true;
            if (profTerm) matchProf = window.agendaSameProf(t.profesional, profTerm);
            
            return matchSearch && matchProf;
        };
            
        pendientes = pendientes.filter(filterFn);
        confirmados = confirmados.filter(filterFn);
        eliminados = eliminados.filter(filterFn);
    }
    
    const urlParams = new URLSearchParams(window.location.search);
    const focusId = urlParams.get('focus');
    
    // Reseteamos el límite del historial si cambia la búsqueda para no perder resultados
    if (typeof window.lastHistorySearchTerm === 'undefined' || window.lastHistorySearchTerm !== searchTerm) {
        window.historyLimit = 15;
        window.trashLimit = 15;
        window.lastHistorySearchTerm = searchTerm;
    }

    const now = new Date();
    const futuros = [];
    const pasados = [];
    
    confirmados.forEach(t => {
        const tDate = new Date(t.fecha.replace(/-/g, '/') + ' ' + t.hora);
        if (tDate < now) pasados.push(t);
        else futuros.push(t);
    });
    
    futuros.sort((a, b) => (a.fecha + ' ' + a.hora).localeCompare(b.fecha + ' ' + b.hora));
    pasados.sort((a, b) => (b.fecha + ' ' + b.hora).localeCompare(a.fecha + ' ' + a.hora));

    // Separar pendientes en futuros (Por Confirmar) y viejos (Vencidos)
    const pendientesFuturos = [];
    const pendientesViejos = [];
    pendientes.forEach(t => {
        const tDate = new Date(t.fecha.replace(/-/g, '/') + ' ' + t.hora);
        if (tDate < now) {
            pendientesViejos.push(t);
        } else {
            pendientesFuturos.push(t);
        }
    });

    // Ordenar pendientes futuros:
    // 1) Prioridad a los de HOY
    // 2) Fecha ascendente (más próximo primero)
    // 3) Horario ascendente (próximo horario primero)
    // 4) Si coinciden fecha y horario, por orden de llegada al sistema (created_at / fecha_creacion y luego id ascendente)
    const getArrivalTs = (t) => {
        const raw = t.fecha_creacion || t.created_at || t.creado_en || '';
        if (raw) {
            const parsed = Date.parse(String(raw).replace(' ', 'T'));
            if (!isNaN(parsed)) return parsed;
        }
        return Number(t.id) || 0;
    };

    pendientesFuturos.sort((a, b) => {
        const aIsToday = a.fecha === todayStr ? 0 : 1;
        const bIsToday = b.fecha === todayStr ? 0 : 1;
        if (aIsToday !== bIsToday) return aIsToday - bIsToday;

        const fechaCmp = String(a.fecha || '').localeCompare(String(b.fecha || ''));
        if (fechaCmp !== 0) return fechaCmp;

        const horaCmp = String(a.hora || '').substring(0, 5).localeCompare(String(b.hora || '').substring(0, 5));
        if (horaCmp !== 0) return horaCmp;

        const arrivalDiff = getArrivalTs(a) - getArrivalTs(b);
        if (arrivalDiff !== 0) return arrivalDiff;
        return (Number(a.id) || 0) - (Number(b.id) || 0);
    });

    // Detectar colisiones (mismo día y mismo horario) para mostrar el orden de llegada (1°, 2°, ...)
    const pendSlotTotals = {};
    pendientesFuturos.forEach(t => {
        const key = `${t.fecha}_${String(t.hora || '').substring(0, 5)}`;
        pendSlotTotals[key] = (pendSlotTotals[key] || 0) + 1;
    });
    const pendSlotSeq = {};

    // DIBUJAR PENDIENTES
    if (listPend) {
        listPend.innerHTML = '';
        if (pendientesFuturos.length === 0) listPend.innerHTML = `<div class="p-6 rounded-2xl border border-slate-200 text-center" style="background:#f8fafc;"><p class="text-sm font-medium text-slate-400">${searchTerm ? 'No se encontraron resultados de la búsqueda' : 'No hay turnos pendientes'}</p></div>`;
        
        pendientesFuturos.forEach(t => {
            const fParts = t.fecha.split('-');
            const fDisplay = fParts.length === 3 ? `${fParts[2]}/${fParts[1]}/${fParts[0]}` : t.fecha;
            const esHoyPend = t.fecha === todayStr;
            const horaShort = String(t.hora || '').substring(0, 5);
            const slotKey = `${t.fecha}_${horaShort}`;
            pendSlotSeq[slotKey] = (pendSlotSeq[slotKey] || 0) + 1;
            const hasSameSlotCollision = pendSlotTotals[slotKey] > 1;
            const arrivalOrder = pendSlotSeq[slotKey];
            const arrivalBadge = hasSameSlotCollision
                ? `<span class="text-[10px] font-black px-2 py-0.5 rounded-full ${arrivalOrder === 1 ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-slate-100 text-slate-600 border border-slate-200'}" title="Orden en que llegó la solicitud al sistema">${arrivalOrder}° en llegar</span>`
                : '';
            const focusClass = focusId == t.id ? 'ring-4 ring-primary ring-offset-2 scale-[1.02] transition-transform duration-500' : '';
            
            let countdownBadge = '';
            const secLeft = parseInt(t.segundos_restantes_sena, 10);
            const isTransf = t.metodo_pago && (t.metodo_pago.toLowerCase().includes('transferencia') || t.metodo_pago.toLowerCase().includes('seña'));
            if (!isNaN(secLeft) && secLeft > 0 && isTransf) {
                const mins = Math.floor(secLeft / 60);
                const secs = secLeft % 60;
                const timeStr = `${mins}:${secs < 10 ? '0' : ''}${secs}`;
                countdownBadge = `
                    <div class="mt-2 mb-3 p-2.5 rounded-xl bg-amber-50 border border-amber-200/90 flex items-center justify-between text-xs text-amber-900 font-extrabold" data-countdown-turno="${t.id}" data-seconds-left="${secLeft}">
                        <span class="flex items-center gap-1.5"><span class="material-symbols-outlined text-[16px] text-amber-600 animate-pulse">timer</span> Seña pendiente:</span>
                        <span class="font-mono text-amber-800 bg-amber-100/90 px-2 py-0.5 rounded-lg text-xs font-black countdown-display">${timeStr}</span>
                    </div>
                `;
            }

            listPend.innerHTML += `
                <div id="turno-${t.id}" onclick="if(!event.target.closest('button')) window.openEditTurnoModal('${t.id}')" class="shadow-sm rounded-2xl p-5 hover:shadow-lg cursor-pointer transition-all relative overflow-hidden ${focusClass}" style="background-color: #ffffff; border: 1px solid ${esHoyPend ? '#fbbf24' : '#e2e8f0'};">
                    <div class="absolute top-0 left-0 w-1.5 h-full ${esHoyPend ? 'bg-primary' : 'bg-amber-400'}"></div>
                    <div class="flex justify-between items-start gap-2 flex-wrap mb-3">
                        <div class="flex items-center gap-1.5 flex-wrap">
                            ${esHoyPend ? `<span class="text-[10px] font-black uppercase px-2 py-0.5 rounded-md bg-primary text-white tracking-wider">HOY</span>` : ''}
                            <span class="text-xs font-bold px-2.5 py-1 rounded-lg uppercase tracking-wider" style="background-color: #fef3c7; color: #92400e;">${esHoyPend ? horaShort + ' hs' : fDisplay + ' • ' + horaShort + ' hs'}</span>
                            ${arrivalBadge}
                        </div>
                        ${t.profesional && t.profesional !== 'Cualquiera (Sin preferencia)' ? `<span class="px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1" style="background-color: #f1f5f9; color: #475569;"><span class="material-symbols-outlined text-[14px]">person</span> ${t.profesional}</span>` : ''}
                    </div>
                    <p class="text-lg font-bold mb-1" style="color: #1e293b;">${escapeHtml(t.cliente_nombre || (t.nombre + ' ' + (t.apellido || '')))}</p>
                    <div class="flex items-center gap-3 mb-3">
                        <p class="text-sm font-medium flex items-center gap-1.5 px-3 py-1.5 rounded-lg border" style="color: #475569; background-color: #f8fafc; border-color: #e2e8f0;"><span class="material-symbols-outlined text-[16px]">call</span> ${escapeHtml(t.cliente_celular || t.celular || '')}</p>
                        <button onclick="window.contactarWhatsApp('${t.id}')" class="text-emerald-600 bg-emerald-50 hover:bg-emerald-100 p-1.5 rounded-lg transition-colors flex items-center justify-center border border-emerald-100" title="Enviar WhatsApp"><span class="material-symbols-outlined text-[18px]">chat</span></button>
                    </div>
                    ${countdownBadge}
                    ${t.metodo_pago ? `<p class="text-sm mb-1 flex items-center gap-2" style="color: #475569;"><span class="material-symbols-outlined text-[18px] text-slate-500">payments</span> <span class="font-medium">${t.metodo_pago}</span></p>` : ''}
                    <p class="text-sm mb-5 flex flex-wrap items-center gap-2" style="color: #475569;"><span class="material-symbols-outlined text-[18px] text-slate-500">spa</span> <span class="font-medium">${escapeHtml(t.servicio || '')}</span> <span class="inline-flex items-center gap-0.5 text-[11px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md"><span class="material-symbols-outlined text-[13px]">schedule</span>${window.formatAgendaDuration(window.resolveAgendaTurnoDuration(t))}</span></p>
                    
                    <div class="flex items-center gap-3 pt-4 border-t" style="border-color: #e2e8f0;">
                        <button onclick="window.confirmarTurnoAdmin('${t.id}')" class="flex-1 bg-amber-500 hover:bg-amber-600 text-white text-sm font-bold py-2.5 rounded-xl transition-colors flex items-center justify-center gap-1 shadow-sm shadow-amber-500/20">
                            <span class="material-symbols-outlined text-[18px]">check</span> Confirmar
                        </button>
                        <button onclick="window.cancelarTurnoAdmin('${t.id}')" class="bg-red-50 hover:bg-red-100 text-red-600 text-sm font-bold py-2.5 px-4 rounded-xl transition-colors flex items-center justify-center border border-red-100" title="Eliminar turno">
                            <span class="material-symbols-outlined text-[18px]">close</span>
                        </button>
                    </div>
                </div>
            `;
        });

        // Intervalo para actualizar el contador de seña cada 1 segundo
        if (window._agendaCountdownInterval) clearInterval(window._agendaCountdownInterval);
        window._agendaCountdownInterval = setInterval(() => {
            const badges = document.querySelectorAll('[data-countdown-turno]');
            if (!badges || badges.length === 0) return;
            badges.forEach(badge => {
                let s = parseInt(badge.getAttribute('data-seconds-left'), 10);
                if (isNaN(s)) return;
                s--;
                if (s <= 0) {
                    badge.innerHTML = '<span class="text-rose-600 font-extrabold flex items-center gap-1"><span class="material-symbols-outlined text-[15px]">timer_off</span> Tiempo de seña expirado (auto-liberando)</span>';
                    badge.removeAttribute('data-countdown-turno');
                } else {
                    badge.setAttribute('data-seconds-left', s);
                    const m = Math.floor(s / 60);
                    const sec = s % 60;
                    const disp = badge.querySelector('.countdown-display');
                    if (disp) disp.textContent = `${m}:${sec < 10 ? '0' : ''}${sec}`;
                }
            });
        }, 1000);
    }

    const countPendSpan = document.getElementById('countPendientes');
    if (countPendSpan) {
        countPendSpan.textContent = pendientesFuturos.length;
    }

    // Sincronizar menú rápido móvil y aviso compacto de pendientes
    window._lastMobilePendingCount = pendientesFuturos.length;
    const mobPendBadge = document.getElementById('mobNavPendCount');
    if (mobPendBadge) {
        mobPendBadge.textContent = String(pendientesFuturos.length);
        mobPendBadge.classList.toggle('hidden', pendientesFuturos.length === 0);
    }
    const mobQuickBar = document.getElementById('mobilePendingQuickBar');
    const mobQuickText = document.getElementById('mobilePendingQuickText');
    if (mobQuickBar && mobQuickText) {
        if (pendientesFuturos.length > 0 && window.mobileAgendaSection !== 'pendientes') {
            const nPend = pendientesFuturos.length;
            const hoyPend = pendientesFuturos.filter(t => t.fecha === todayStr).length;
            mobQuickText.textContent = hoyPend > 0
                ? `${nPend} pendiente${nPend === 1 ? '' : 's'} por confirmar (${hoyPend} para hoy)`
                : `Tenés ${nPend} turno${nPend === 1 ? '' : 's'} pendiente${nPend === 1 ? '' : 's'} por confirmar`;
            mobQuickBar.classList.remove('hidden');
        } else {
            mobQuickBar.classList.add('hidden');
        }
    }

    // DIBUJAR PENDIENTES VIEJOS (VENCIDOS)
    const listVencidos = document.getElementById('lista-vencidos');
    if (listVencidos) {
        listVencidos.innerHTML = '';
        if (pendientesViejos.length === 0) {
            listVencidos.innerHTML = `<div class="p-8 text-center text-sm font-medium text-slate-400 rounded-xl border border-slate-200" style="background:#f8fafc;">${searchTerm ? 'No se encontraron resultados de la búsqueda' : 'No hay turnos vencidos.'}</div>`;
        } else {
            const gruposVencidos = {};
            pendientesViejos.forEach(t => {
                if (!gruposVencidos[t.fecha]) gruposVencidos[t.fecha] = [];
                gruposVencidos[t.fecha].push(t);
            });

            const fechasVencidos = Object.keys(gruposVencidos).sort((a, b) => b.localeCompare(a));
            fechasVencidos.forEach(fecha => {
                const [yyyy, mm, dd] = fecha.split('-');
                const formatFecha = `${dd}/${mm}/${yyyy}`;
                const turnosCount = gruposVencidos[fecha].length;
                const turnosText = turnosCount === 1 ? '1 turno' : `${turnosCount} turnos`;

                let htmlDia = `
                    <div class="mb-8">
                        <h3 class="font-bold text-slate-800 mb-4 flex items-center gap-2 opacity-80">
                            <span class="material-symbols-outlined text-[20px]">history_toggle_off</span> 
                            ${formatFecha}
                            <span class="text-[11px] font-bold px-2 py-0.5 rounded-md ml-1 border border-slate-200" style="background:#f1f5f9;color:#64748b;">${turnosText}</span>
                        </h3>
                        <div class="space-y-3">
                `;

                gruposVencidos[fecha].forEach(t => {
                    htmlDia += `
                        <div id="turno-${t.id}" onclick="if(!event.target.closest('button')) window.openEditTurnoModal('${t.id}')" class="shadow-sm rounded-2xl p-5 hover:shadow-lg cursor-pointer transition-shadow relative overflow-hidden" style="background-color: #ffffff; border: 1px solid #e2e8f0;">
                            <div class="absolute top-0 left-0 w-1.5 h-full bg-amber-400"></div>
                            <div class="flex justify-between items-start mb-3">
                                <span class="text-xs font-bold px-3 py-1 rounded-lg uppercase tracking-wider" style="background-color: #fef3c7; color: #92400e;">${t.hora} hs</span>
                                ${t.profesional && t.profesional !== 'Cualquiera (Sin preferencia)' ? `<span class="px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1" style="background-color: #f1f5f9; color: #475569;"><span class="material-symbols-outlined text-[14px]">person</span> ${t.profesional}</span>` : ''}
                            </div>
                            <p class="text-lg font-bold mb-1" style="color: #1e293b;">${escapeHtml(t.cliente_nombre || (t.nombre + ' ' + (t.apellido || '')))}</p>
                            <div class="flex items-center gap-3 mb-4">
                                <p class="text-sm font-medium flex items-center gap-1.5 px-3 py-1.5 rounded-lg border" style="color: #475569; background-color: #f8fafc; border-color: #e2e8f0;"><span class="material-symbols-outlined text-[16px]">call</span> ${escapeHtml(t.cliente_celular || t.celular || '')}</p>
                                <button onclick="window.contactarWhatsApp('${t.id}')" class="text-emerald-600 bg-emerald-50 hover:bg-emerald-100 p-1.5 rounded-lg transition-colors flex items-center justify-center border border-emerald-100" title="Enviar WhatsApp"><span class="material-symbols-outlined text-[18px]">chat</span></button>
                            </div>
                            ${t.metodo_pago ? `<p class="text-sm mb-1 flex items-center gap-2" style="color: #475569;"><span class="material-symbols-outlined text-[18px] text-slate-500">payments</span> <span class="font-medium">${t.metodo_pago}</span></p>` : ''}
                            <p class="text-sm mb-5 flex flex-wrap items-center gap-2" style="color: #475569;"><span class="material-symbols-outlined text-[18px] text-slate-500">spa</span> <span class="font-medium">${escapeHtml(t.servicio || '')}</span> <span class="inline-flex items-center gap-0.5 text-[11px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md"><span class="material-symbols-outlined text-[13px]">schedule</span>${window.formatAgendaDuration(window.resolveAgendaTurnoDuration(t))}</span></p>
                            <div class="flex items-center gap-3 pt-4 border-t" style="border-color: #e2e8f0;">
                                <button onclick="window.confirmarTurnoAdmin('${t.id}')" class="flex-1 bg-amber-500 hover:bg-amber-600 text-white text-sm font-bold py-2.5 rounded-xl transition-colors flex items-center justify-center gap-1 shadow-sm shadow-amber-500/20">
                                    <span class="material-symbols-outlined text-[18px]">check</span> Confirmar
                                </button>
                                <button onclick="window.cancelarTurnoAdmin('${t.id}')" class="bg-red-50 hover:bg-red-100 text-red-600 text-sm font-bold py-2.5 px-4 rounded-xl transition-colors flex items-center justify-center border border-red-100" title="Eliminar turno">
                                    <span class="material-symbols-outlined text-[18px]">close</span>
                                </button>
                            </div>
                        </div>
                    `;
                });

                htmlDia += `</div></div>`;
                gruposVencidos[fecha] = []; // Clear
                listVencidos.innerHTML += htmlDia;
            });
        }
    }

    if (focusId) {
        setTimeout(() => {
            const el = document.getElementById('turno-' + focusId);
            if (el) el.scrollIntoView({behavior: 'smooth', block: 'center'});
        }, 500);
    }

    // Actualizar tira semanal estilo iOS con los turnos filtrados por profesional/búsqueda
    renderIosAgendaWeekStrip(confirmados, pendientes);

    // DIBUJAR CONFIRMADOS (FUTUROS o DÍA SELECCIONADO EN ESTILO iOS)
    const listConf = document.getElementById('lista-confirmados');
    if (listConf) {
        listConf.innerHTML = '';

        // Si hay un día seleccionado en la tira iOS y no hay texto de búsqueda activo
        if (window.iosAgendaSelectedDate && !searchTerm) {
            const dayAllConfirmed = confirmados.filter(t => t.fecha === window.iosAgendaSelectedDate);
            if (window.iosAgendaDisplayMode === 'timeline') {
                renderIosAgendaTimeline(listConf, window.iosAgendaSelectedDate, dayAllConfirmed);
            } else if (dayAllConfirmed.length === 0) {
                listConf.innerHTML = `
                    <div class="p-8 text-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70">
                        <span class="material-symbols-outlined text-4xl text-slate-300 mb-2 block">event_available</span>
                        <p class="text-sm font-bold text-slate-600 mb-1">No hay turnos confirmados para este día</p>
                        <button type="button" onclick="window.clearIosAgendaDateFilter()" class="mt-3 px-4 py-2 rounded-full bg-primary text-white text-xs font-extrabold shadow-xs hover:opacity-95 transition-all cursor-pointer">
                            Ver todos los próximos
                        </button>
                    </div>`;
            } else {
                const gruposDay = { [window.iosAgendaSelectedDate]: dayAllConfirmed };
                Object.keys(gruposDay).forEach(fecha => {
                    const [yyyy, mm, dd] = fecha.split('-');
                    const dateObj = new Date(yyyy, mm - 1, dd);
                    const esHoy = new Date().toDateString() === dateObj.toDateString();
                    const formatFecha = `${dd}/${mm}/${yyyy}`;
                    const turnosCount = gruposDay[fecha].length;
                    const turnosText = turnosCount === 1 ? '1 turno' : `${turnosCount} turnos`;

                    let htmlDia = `
                        <div id="dia-${fecha}" class="mb-4 scroll-mt-24">
                            <h3 class="font-bold text-slate-800 mb-3 flex items-center gap-2 ${esHoy ? 'text-primary' : ''}">
                                <span class="material-symbols-outlined text-[20px]">${esHoy ? 'today' : 'event'}</span> 
                                ${esHoy ? 'Hoy, ' + formatFecha : formatFecha}
                                <span class="text-[11px] font-bold px-2 py-0.5 rounded-md ml-1 border border-slate-200" style="background:#f1f5f9;color:#64748b;">${turnosText}</span>
                            </h3>
                            <div class="space-y-3">
                    `;
                    gruposDay[fecha].forEach(t => {
                        const tIcon = window.getAgendaServiceIcon(t);
                        const accent = window.iosAgendaGetServiceColor(t);
                        const isAttended = typeof window.isTurnoAsistido === 'function' ? window.isTurnoAsistido(t) : (parseInt(t.asistio) === 1 || t.asistio === 'si' || t.asistio === true || t.estado === 'atendido' || t.estado === 'asistio');
                        const isNoAsistio = parseInt(t.no_asistio) === 1 || t.no_asistio === 'si' || t.no_asistio === true;
                        const asistBtn = isAttended
                            ? `<button onclick="event.stopPropagation(); window.toggleAsistenciaTurno('${t.id}', 0)" class="text-xs font-extrabold px-3 py-1 rounded-lg border border-emerald-300 bg-emerald-100 text-emerald-800 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 transition-all flex items-center gap-1 shadow-xs" title="Asistencia registrada. Haz clic si el cliente NO asistió"><span class="material-symbols-outlined text-[15px]">check_circle</span> Asistió</button>`
                            : (isNoAsistio
                                ? `<button onclick="event.stopPropagation(); window.toggleAsistenciaTurno('${t.id}', 1)" class="text-xs font-extrabold px-3 py-1 rounded-lg border border-rose-300 bg-rose-50 text-rose-800 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 transition-all flex items-center gap-1 shadow-xs" title="Marcado como que NO asistió. Haz clic para registrar asistencia"><span class="material-symbols-outlined text-[15px]">cancel</span> No asistió</button>`
                                : `<button onclick="event.stopPropagation(); window.toggleAsistenciaTurno('${t.id}', 1)" class="text-xs font-extrabold px-3 py-1 rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 transition-all flex items-center gap-1 shadow-xs" title="Marcar si asistió al turno"><span class="material-symbols-outlined text-[15px]">how_to_reg</span> ¿Asistió?</button>`);

                        htmlDia += `
                            <div id="turno-${t.id}" onclick="if(!event.target.closest('button')) window.openEditTurnoModal('${t.id}')" class="shadow-sm rounded-2xl p-5 hover:shadow-lg cursor-pointer transition-shadow relative overflow-hidden" style="background-color: #ffffff; border: 1px solid #e2e8f0;">
                                <div class="absolute top-0 left-0 w-1.5 h-full" style="background-color: ${accent};"></div>
                                <div class="flex justify-between items-start mb-3">
                                    <span class="text-xs font-bold px-3 py-1 rounded-lg uppercase tracking-wider" style="background-color: color-mix(in srgb, ${accent} 14%, #ffffff); color: ${accent};">${t.hora} hs</span>
                                    <div class="flex items-center gap-2">
                                        ${asistBtn}
                                        ${t.profesional && t.profesional !== 'Cualquiera (Sin preferencia)' ? `<span class="px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1" style="background-color: #f1f5f9; color: #475569;"><span class="material-symbols-outlined text-[14px]">person</span> ${t.profesional}</span>` : ''}
                                    </div>
                                </div>
                                <p class="text-lg font-bold mb-1" style="color: #1e293b;">${escapeHtml(t.cliente_nombre || (t.nombre + ' ' + (t.apellido || '')))}</p>
                                <div class="flex items-center gap-3 mb-4">
                                    <p class="text-sm font-medium flex items-center gap-1.5 px-3 py-1.5 rounded-lg border" style="color: #475569; background-color: #f8fafc; border-color: #e2e8f0;"><span class="material-symbols-outlined text-[16px]">call</span> ${escapeHtml(t.cliente_celular || t.celular || '')}</p>
                                    <button onclick="window.contactarWhatsApp('${t.id}')" class="text-emerald-600 bg-emerald-50 hover:bg-emerald-100 p-1.5 rounded-lg transition-colors flex items-center justify-center border border-emerald-100" title="Enviar WhatsApp"><span class="material-symbols-outlined text-[18px]">chat</span></button>
                                </div>
                                ${t.metodo_pago ? `<p class="text-sm mb-1 flex items-center gap-2" style="color: #475569;"><span class="material-symbols-outlined text-[18px] text-slate-500">payments</span> <span class="font-medium">${t.metodo_pago}</span></p>` : ''}
                                <p class="text-sm mb-5 flex flex-wrap items-center gap-2" style="color: #475569;"><span class="material-symbols-outlined text-[18px] text-slate-500">${tIcon}</span> <span class="font-medium">${escapeHtml(t.servicio || '')}</span> <span class="inline-flex items-center gap-0.5 text-[11px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md"><span class="material-symbols-outlined text-[13px]">schedule</span>${window.formatAgendaDuration(window.resolveAgendaTurnoDuration(t))}</span></p>
                                <div class="flex items-center gap-3 pt-4 border-t" style="border-color: #e2e8f0;">
                                    <button onclick="window.enviarAvisoConfirmacion('${t.id}')" class="text-xs sm:text-sm font-bold py-2.5 px-3 rounded-xl transition-all flex items-center justify-center gap-1.5 border bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100 shadow-2xs cursor-pointer" title="Avisar al cliente que su turno está confirmado">
                                        <span class="material-symbols-outlined text-[17px] text-emerald-600">mark_chat_read</span> Avisar
                                    </button>
                                    <button onclick="window.recordatorioWhatsApp('${t.id}')" class="flex-1 text-sm font-bold py-2.5 rounded-xl transition-colors flex items-center justify-center gap-1 border" style="background-color: #eff6ff; color: #1d4ed8; border-color: #bfdbfe;" title="Enviar recordatorio">
                                        <span class="material-symbols-outlined text-[18px]">notifications_active</span> Recordar
                                    </button>
                                    <button onclick="window.cancelarTurnoAdmin('${t.id}')" class="bg-red-50 hover:bg-red-100 text-red-600 text-sm font-bold py-2.5 px-4 rounded-xl transition-colors flex items-center justify-center border border-red-100" title="Eliminar turno">
                                        <span class="material-symbols-outlined text-[18px]">close</span>
                                    </button>
                                </div>
                            </div>
                        `;
                    });
                    htmlDia += `</div></div>`;
                    listConf.innerHTML += htmlDia;
                });
            }
        } else if (futuros.length === 0) {
            listConf.innerHTML = `<div class="p-8 text-center text-sm font-medium text-slate-400 rounded-xl border border-slate-200" style="background:#f8fafc;">${searchTerm ? 'No se encontraron resultados de la búsqueda' : 'Aún no tienes turnos próximos.'}</div>`;
        } else {
            const gruposConf = {};
            futuros.forEach(t => {
                if (!gruposConf[t.fecha]) gruposConf[t.fecha] = [];
                gruposConf[t.fecha].push(t);
            });

            // Orden cronológico ascendente (el día más próximo primero)
            const fechasConf = Object.keys(gruposConf).sort((a, b) => a.localeCompare(b));
            fechasConf.forEach(fecha => {
                const [yyyy, mm, dd] = fecha.split('-');
                const dateObj = new Date(yyyy, mm - 1, dd);
                const esHoy = new Date().toDateString() === dateObj.toDateString();
                const formatFecha = `${dd}/${mm}/${yyyy}`;
                
                const turnosCount = gruposConf[fecha].length;
                const turnosText = turnosCount === 1 ? '1 turno' : `${turnosCount} turnos`;

                let htmlDia = `
                    <div id="dia-${fecha}" class="mb-8 scroll-mt-24">
                        <h3 class="font-bold text-slate-800 mb-4 flex items-center gap-2 ${esHoy ? 'text-primary' : ''}">
                            <span class="material-symbols-outlined text-[20px]">${esHoy ? 'today' : 'event'}</span> 
                            ${esHoy ? 'Hoy, ' + formatFecha : formatFecha}
                            <span class="text-[11px] font-bold px-2 py-0.5 rounded-md ml-1 border border-slate-200" style="background:#f1f5f9;color:#64748b;">${turnosText}</span>
                        </h3>
                        <div class="space-y-3">
                `;

                // Renderizar cada turno clásico individualmente de manera limpia
                gruposConf[fecha].forEach(t => {
                    const tIcon = window.getAgendaServiceIcon(t);
                    const isAttended = typeof window.isTurnoAsistido === 'function' ? window.isTurnoAsistido(t) : (parseInt(t.asistio) === 1 || t.asistio === 'si' || t.asistio === true || t.estado === 'atendido' || t.estado === 'asistio');
                    const isNoAsistio = parseInt(t.no_asistio) === 1 || t.no_asistio === 'si' || t.no_asistio === true;
                    const asistBtn = isAttended
                        ? `<button onclick="event.stopPropagation(); window.toggleAsistenciaTurno('${t.id}', 0)" class="text-xs font-extrabold px-3 py-1 rounded-lg border border-emerald-300 bg-emerald-100 text-emerald-800 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 transition-all flex items-center gap-1 shadow-xs" title="Asistencia registrada. Haz clic si el cliente NO asistió"><span class="material-symbols-outlined text-[15px]">check_circle</span> Asistió</button>`
                        : (isNoAsistio
                            ? `<button onclick="event.stopPropagation(); window.toggleAsistenciaTurno('${t.id}', 1)" class="text-xs font-extrabold px-3 py-1 rounded-lg border border-rose-300 bg-rose-50 text-rose-800 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 transition-all flex items-center gap-1 shadow-xs" title="Marcado como que NO asistió. Haz clic para registrar asistencia"><span class="material-symbols-outlined text-[15px]">cancel</span> No asistió</button>`
                            : `<button onclick="event.stopPropagation(); window.toggleAsistenciaTurno('${t.id}', 1)" class="text-xs font-extrabold px-3 py-1 rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 transition-all flex items-center gap-1 shadow-xs" title="Marcar si asistió al turno"><span class="material-symbols-outlined text-[15px]">how_to_reg</span> ¿Asistió?</button>`);

                    htmlDia += `
                        <div id="turno-${t.id}" onclick="if(!event.target.closest('button')) window.openEditTurnoModal('${t.id}')" class="shadow-sm rounded-2xl p-5 hover:shadow-lg cursor-pointer transition-shadow relative overflow-hidden" style="background-color: #ffffff; border: 1px solid #e2e8f0;">
                            <div class="absolute top-0 left-0 w-1.5 h-full bg-blue-500"></div>
                            <div class="flex justify-between items-start mb-3">
                                <span class="text-xs font-bold px-3 py-1 rounded-lg uppercase tracking-wider" style="background-color: #eff6ff; color: #1d4ed8;">${t.hora} hs</span>
                                <div class="flex items-center gap-2">
                                    ${asistBtn}
                                    ${t.profesional && t.profesional !== 'Cualquiera (Sin preferencia)' ? `<span class="px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1" style="background-color: #f1f5f9; color: #475569;"><span class="material-symbols-outlined text-[14px]">person</span> ${t.profesional}</span>` : ''}
                                </div>
                            </div>
                            <p class="text-lg font-bold mb-1" style="color: #1e293b;">${escapeHtml(t.cliente_nombre || (t.nombre + ' ' + (t.apellido || '')))}</p>
                            <div class="flex items-center gap-3 mb-4">
                                <p class="text-sm font-medium flex items-center gap-1.5 px-3 py-1.5 rounded-lg border" style="color: #475569; background-color: #f8fafc; border-color: #e2e8f0;"><span class="material-symbols-outlined text-[16px]">call</span> ${escapeHtml(t.cliente_celular || t.celular || '')}</p>
                                <button onclick="window.contactarWhatsApp('${t.id}')" class="text-emerald-600 bg-emerald-50 hover:bg-emerald-100 p-1.5 rounded-lg transition-colors flex items-center justify-center border border-emerald-100" title="Enviar WhatsApp"><span class="material-symbols-outlined text-[18px]">chat</span></button>
                            </div>
                            ${t.metodo_pago ? `<p class="text-sm mb-1 flex items-center gap-2" style="color: #475569;"><span class="material-symbols-outlined text-[18px] text-slate-500">payments</span> <span class="font-medium">${t.metodo_pago}</span></p>` : ''}
                            <p class="text-sm mb-5 flex flex-wrap items-center gap-2" style="color: #475569;"><span class="material-symbols-outlined text-[18px] text-slate-500">${tIcon}</span> <span class="font-medium">${escapeHtml(t.servicio || '')}</span> <span class="inline-flex items-center gap-0.5 text-[11px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md"><span class="material-symbols-outlined text-[13px]">schedule</span>${window.formatAgendaDuration(window.resolveAgendaTurnoDuration(t))}</span></p>
                            <div class="flex items-center gap-3 pt-4 border-t" style="border-color: #e2e8f0;">
                                <button onclick="window.enviarAvisoConfirmacion('${t.id}')" class="text-xs sm:text-sm font-bold py-2.5 px-3 rounded-xl transition-all flex items-center justify-center gap-1.5 border bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100 shadow-2xs cursor-pointer" title="Avisar al cliente que su turno está confirmado">
                                    <span class="material-symbols-outlined text-[17px] text-emerald-600">mark_chat_read</span> Avisar
                                </button>
                                <button onclick="window.recordatorioWhatsApp('${t.id}')" class="flex-1 text-sm font-bold py-2.5 rounded-xl transition-colors flex items-center justify-center gap-1 border" style="background-color: #eff6ff; color: #1d4ed8; border-color: #bfdbfe;" title="Enviar recordatorio">
                                    <span class="material-symbols-outlined text-[18px]">notifications_active</span> Recordar
                                </button>
                                <button onclick="window.cancelarTurnoAdmin('${t.id}')" class="bg-red-50 hover:bg-red-100 text-red-600 text-sm font-bold py-2.5 px-4 rounded-xl transition-colors flex items-center justify-center border border-red-100" title="Eliminar turno">
                                    <span class="material-symbols-outlined text-[18px]">close</span>
                                </button>
                            </div>
                        </div>
                    `;
                });
                htmlDia += `</div></div>`;
                listConf.innerHTML += htmlDia;
            });
        }
    }

    // DIBUJAR HISTORIAL (PASADOS)
    const listHist = document.getElementById('lista-historial');
    if (listHist) {
        listHist.innerHTML = '';
        if (pasados.length === 0) {
            listHist.innerHTML = `<div class="p-8 text-center text-sm font-medium text-slate-400 rounded-xl border border-slate-200" style="background:#f8fafc;">${searchTerm ? 'No se encontraron resultados de la búsqueda' : 'El historial está vacío.'}</div>`;
        } else {
            const pasadosToShow = pasados.slice(0, window.historyLimit);
            const hasMore = pasados.length > window.historyLimit;

            const gruposHist = {};
            pasadosToShow.forEach(t => {
                if (!gruposHist[t.fecha]) gruposHist[t.fecha] = [];
                gruposHist[t.fecha].push(t);
            });

            const fechasHist = Object.keys(gruposHist).sort((a, b) => b.localeCompare(a));
            let globalHistIndex = 0;
            fechasHist.forEach(fecha => {
                const [yyyy, mm, dd] = fecha.split('-');
                const formatFecha = `${dd}/${mm}/${yyyy}`;
                
                const turnosCount = gruposHist[fecha].length;
                const turnosText = turnosCount === 1 ? '1 turno' : `${turnosCount} turnos`;

                let htmlDia = `
                    <div class="mb-8">
                        <h3 class="font-bold text-slate-800 mb-4 flex items-center gap-2 opacity-80">
                            <span class="material-symbols-outlined text-[20px]">history</span> 
                            ${formatFecha}
                            <span class="text-[11px] font-bold px-2 py-0.5 rounded-md ml-1 border border-slate-200" style="background:#f1f5f9;color:#64748b;">${turnosText}</span>
                        </h3>
                        <div class="space-y-3">
                `;
                
                gruposHist[fecha].forEach(t => {
                    globalHistIndex++;
                    const isNewLoaded = window.isLoadingMoreHistory && globalHistIndex > (window.historyLimit - 15);
                    const animClass = isNewLoaded ? 'animate-new-item' : '';
                    const customStyle = isNewLoaded ? 'opacity: 0;' : 'opacity: 0.85;';
                    const isAttended = typeof window.isTurnoAsistido === 'function' ? window.isTurnoAsistido(t) : (parseInt(t.asistio) === 1 || t.asistio === 'si' || t.asistio === true || t.estado === 'atendido' || t.estado === 'asistio');
                    const isNoAsistio = parseInt(t.no_asistio) === 1 || t.no_asistio === 'si' || t.no_asistio === true;
                    const asistBtn = isAttended
                        ? `<button onclick="event.stopPropagation(); window.toggleAsistenciaTurno('${t.id}', 0)" class="text-xs font-black px-3 py-1 rounded-lg border border-emerald-300 bg-emerald-100 text-emerald-800 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 transition-all flex items-center gap-1 shadow-xs" title="Asistencia confirmada. Haz clic si el cliente NO asistió"><span class="material-symbols-outlined text-[15px]">check_circle</span> Asistió</button>`
                        : (isNoAsistio
                            ? `<button onclick="event.stopPropagation(); window.toggleAsistenciaTurno('${t.id}', 1)" class="text-xs font-black px-3 py-1 rounded-lg border border-rose-300 bg-rose-50 text-rose-800 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 transition-all flex items-center gap-1 shadow-xs" title="Marcado como que NO asistió. Haz clic para registrar asistencia"><span class="material-symbols-outlined text-[15px]">cancel</span> No asistió</button>`
                            : `<button onclick="event.stopPropagation(); window.toggleAsistenciaTurno('${t.id}', 1)" class="text-xs font-black px-3 py-1 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 transition-all flex items-center gap-1 shadow-xs" title="Marcar si asistió al turno"><span class="material-symbols-outlined text-[15px]">how_to_reg</span> ¿Asistió?</button>`);
                    const tHistIcon = window.getAgendaServiceIcon(t);

                    htmlDia += `
                        <div id="turno-${t.id}" onclick="if(!event.target.closest('button')) window.openEditTurnoModal('${t.id}')" class="shadow-sm rounded-2xl p-5 hover:shadow-lg cursor-pointer transition-all relative overflow-hidden ${animClass}" style="background-color: #ffffff; border: 1px solid #e2e8f0; --target-opacity: 0.85; ${customStyle}">
                            <div class="absolute top-0 left-0 w-1.5 h-full bg-slate-400"></div>
                            <div class="flex justify-between items-start mb-3">
                                <span class="text-xs font-bold px-3 py-1 rounded-lg uppercase tracking-wider" style="background-color: #f1f5f9; color: #475569;">${t.hora} hs</span>
                                <div class="flex items-center gap-2">
                                    ${asistBtn}
                                    ${t.profesional && t.profesional !== 'Cualquiera (Sin preferencia)' ? `<span class="px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1" style="background-color: #f1f5f9; color: #475569;"><span class="material-symbols-outlined text-[14px]">person</span> ${t.profesional}</span>` : ''}
                                </div>
                            </div>
                            <p class="text-lg font-bold mb-1" style="color: #1e293b;">${escapeHtml(t.cliente_nombre || (t.nombre + ' ' + (t.apellido || '')))}</p>
                            <div class="flex items-center gap-3 mb-3">
                                <p class="text-sm font-medium flex items-center gap-1.5 px-3 py-1.5 rounded-lg border" style="color: #475569; background-color: #f8fafc; border-color: #e2e8f0;"><span class="material-symbols-outlined text-[16px]">call</span> ${escapeHtml(t.cliente_celular || t.celular || 'Sin celular')}</p>
                                <button onclick="window.contactarWhatsApp('${t.id}')" class="text-emerald-600 bg-emerald-50 hover:bg-emerald-100 p-1.5 rounded-lg transition-colors flex items-center justify-center border border-emerald-100" title="Enviar WhatsApp"><span class="material-symbols-outlined text-[18px]">chat</span></button>
                            </div>
                            ${t.metodo_pago ? `<p class="text-sm mb-1 flex items-center gap-2" style="color: #475569;"><span class="material-symbols-outlined text-[18px] text-slate-500">payments</span> <span class="font-medium">${t.metodo_pago}</span></p>` : ''}
                            <p class="text-sm mb-4 flex flex-wrap items-center gap-2" style="color: #475569;"><span class="material-symbols-outlined text-[18px] text-slate-500">${tHistIcon}</span> <span class="font-medium">${escapeHtml(t.servicio || '')}</span> <span class="inline-flex items-center gap-0.5 text-[11px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md"><span class="material-symbols-outlined text-[13px]">schedule</span>${window.formatAgendaDuration(window.resolveAgendaTurnoDuration(t))}</span></p>
                            <div class="flex items-center gap-3 pt-3 border-t" style="border-color: #e2e8f0;">
                                <button onclick="window.cancelarTurnoAdmin('${t.id}')" class="bg-red-50 hover:bg-red-100 text-red-600 text-xs font-bold py-2 px-3 rounded-xl transition-colors flex items-center justify-center border border-red-100 gap-1" title="Eliminar turno">
                                    <span class="material-symbols-outlined text-[16px]">delete</span> Eliminar
                                </button>
                            </div>
                        </div>
                    `;
                });
                
                htmlDia += `</div></div>`;
                listHist.innerHTML += htmlDia;
            });
            
            if (hasMore) {
                listHist.innerHTML += `
                    <div class="mt-2 mb-6 flex justify-center">
                        <button id="btnLoadMoreHistory" onclick="window.loadMoreHistory()" class="px-6 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 text-sm font-bold rounded-xl transition-colors border border-slate-200 flex items-center gap-2 shadow-sm">
                            <span class="material-symbols-outlined text-[18px]">expand_more</span> Cargar más turnos
                        </button>
                    </div>
                `;
            }
        }
    }

    // DIBUJAR ELIMINADOS (PAPELERA)
    const listElim = document.getElementById('lista-eliminados');
    if (listElim) {
        const trashDot = document.getElementById('trashBadgeDot');
        if (trashDot) {
            const hasDeleted = (Array.isArray(data) ? data : []).some(t => t.estado === 'eliminado' || t.estado === 'cancelado');
            const isUnread = localStorage.getItem('agendatina_unread_trash') !== 'false';
            if (hasDeleted && isUnread && window.activeAgendaTab !== 'papelera') {
                trashDot.classList.remove('hidden');
            } else if (window.activeAgendaTab === 'papelera') {
                trashDot.classList.add('hidden');
                localStorage.setItem('agendatina_unread_trash', 'false');
            }
        }
        listElim.innerHTML = '';
        
        // Determinar mensaje de límite de auto-eliminación
        let autoDeleteInfo = '';
        const limitDays = window.configData && window.configData.limite_eliminacion_dias !== undefined ? parseInt(window.configData.limite_eliminacion_dias) : 0;
        if (limitDays > 0) {
            autoDeleteInfo = `Los turnos en la papelera se eliminarán automáticamente después de <strong>${limitDays} días</strong>.`;
        } else {
            autoDeleteInfo = `Los turnos eliminados no se borrarán automáticamente.`;
        }

        // Agregar banner informativo al inicio de la papelera
        listElim.innerHTML += `
            <div class="p-4 mb-4 text-slate-600 rounded-2xl border border-slate-200 flex items-start gap-3 text-xs sm:text-sm" style="background-color: #f8fafc;">
                <span class="material-symbols-outlined text-slate-400 text-[20px] shrink-0 mt-0.5">info</span>
                <div>
                    <p class="font-medium text-slate-700 mb-1">${autoDeleteInfo}</p>
                    <p class="text-slate-400 text-[11px] sm:text-xs">Si lo deseas, también puedes borrarlos de forma definitiva de manera manual usando el botón de eliminar por completo.</p>
                </div>
            </div>
        `;

        if (eliminados.length === 0) {
            listElim.innerHTML += `<div class="p-8 text-center text-sm font-medium text-slate-400 rounded-xl border border-slate-200" style="background:#ffffff;">${searchTerm ? 'No se encontraron resultados de la búsqueda' : 'No hay turnos borrados.'}</div>`;
        } else {
            eliminados.sort((a, b) => new Date(b.fecha_eliminado || 0) - new Date(a.fecha_eliminado || 0));
            
            const eliminadosToShow = eliminados.slice(0, window.trashLimit);
            const hasMoreEliminados = eliminados.length > window.trashLimit;
            let globalTrashIndex = 0;
            
            eliminadosToShow.forEach(t => {
                globalTrashIndex++;
                const isNewLoaded = window.isLoadingMoreTrash && globalTrashIndex > (window.trashLimit - 15);
                const animClass = isNewLoaded ? 'animate-new-item' : '';
                const opacityClass = isNewLoaded ? 'opacity-0' : 'opacity-70';
                
                const fParts = t.fecha.split('-');
                const fDisplay = fParts.length === 3 ? `${fParts[2]}/${fParts[1]}` : t.fecha;
                listElim.innerHTML += `
                        <div class="rounded-2xl p-3.5 flex flex-col gap-2.5 ${opacityClass} hover:opacity-100 hover:shadow-md hover:-translate-y-0.5 transition-all mb-3 relative overflow-hidden ${animClass}" style="--target-opacity: 0.7; background-color: #ffffff; border: 1px solid #e2e8f0;">
                            <div class="absolute top-0 left-0 w-1.5 h-full bg-slate-400 opacity-60"></div>
                            <div class="flex justify-between items-start">
                                <div class="flex-1 min-w-0">
                                    <span class="text-[11px] font-bold px-2.5 py-1 rounded-lg inline-flex mb-2 uppercase tracking-wide border items-center gap-1 shadow-2xs" style="background-color: #f1f5f9; color: #475569; border-color: #e2e8f0;">
                                        <span class="material-symbols-outlined text-[14px]">schedule</span> ${fDisplay} • ${t.hora} hs
                                    </span>
                                    <p class="text-base sm:text-lg font-extrabold mb-1.5 leading-tight tracking-tight line-through opacity-70" style="color: #1e293b;">${escapeHtml(t.cliente_nombre || (t.nombre + ' ' + (t.apellido || '')))}</p>
                                    <div class="p-2 rounded-xl" style="background-color: #f8fafc;">
                                        <p class="text-xs font-semibold flex flex-wrap items-center gap-2" style="color: #475569;"><span class="material-symbols-outlined text-[16px] opacity-70">spa</span> <span class="break-words">${escapeHtml(t.servicio || '')}</span> <span class="text-[10px] font-bold text-slate-500 bg-white border border-slate-200 px-1.5 py-0.5 rounded">${window.formatAgendaDuration(window.resolveAgendaTurnoDuration(t))}</span></p>
                                    </div>
                                </div>
                            </div>
                            <div class="flex flex-col sm:flex-row gap-2 mt-1 w-full border-t pt-2.5" style="border-color: #f1f5f9;">
                                <button onclick="window.restaurarTurnoAdmin('${t.id}')" class="w-full sm:flex-1 bg-green-50 hover:bg-green-100 text-green-700 text-xs font-bold py-2 px-3 rounded-xl transition-all flex items-center justify-center gap-1 border border-green-200 shadow-2xs">
                                    <span class="material-symbols-outlined text-[16px]">restore_from_trash</span> Restaurar
                                </button>
                                <button onclick="window.eliminarTurnoPermanente('${t.id}')" class="w-full sm:flex-none bg-red-50 hover:bg-red-100 text-red-600 text-xs font-bold py-2 px-3 rounded-xl transition-all flex items-center justify-center gap-1 border border-red-200 shadow-2xs" title="Eliminar definitivamente">
                                    <span class="material-symbols-outlined text-[16px]">delete_forever</span> <span class="sm:hidden">Eliminar definitivo</span>
                                </button>
                            </div>
                        </div>
                `;
            });
            
            if (hasMoreEliminados) {
                listElim.innerHTML += `
                    <div class="mt-2 mb-6 flex justify-center">
                        <button id="btnLoadMoreTrash" onclick="window.loadMoreTrash()" class="px-6 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 text-sm font-bold rounded-xl transition-colors border border-slate-200 flex items-center gap-2 shadow-sm">
                            <span class="material-symbols-outlined text-[18px]">expand_more</span> Cargar más turnos eliminados
                        </button>
                    </div>
                `;
            }
        }
    }
    // Al finalizar el render, restaurar el tab activo que el usuario tenía seleccionado
    const savedTab = window.activeAgendaTab || 'proximos';
    if (typeof window.switchAgendaTab === 'function') {
        window.switchAgendaTab(savedTab);
    }
};

window.setAgendaProfFilter = function(profName) {
    window.currentAgendaProfTerm = profName;
    const tabsContainer = document.getElementById('profesionalesAgendaTabs');
    if (tabsContainer) tabsContainer.dataset.profs = '';
    window.renderAgendaTurnos(window.agendaData, document.getElementById('agendaSearchInput')?.value || '', profName);
};

// Delegación centralizada a script.js para evitar toasts duplicados
window.cancelarTurnoAdmin = function(id) {
    if (typeof window.cancelarTurnoAdminGlobal === 'function') {
        window.cancelarTurnoAdminGlobal(id);
    } else {
        const doCancel = () => {
            return fetch('backend/cancelar_turno.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({ id: id })
            })
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    if (typeof showToast === 'function') showToast('Turno movido a la Papelera', 'success');
                    if (typeof window.cargarAgenda === 'function') window.cargarAgenda(true);
                    if (typeof window.refreshCalendarData === 'function') window.refreshCalendarData();
                } else {
                    if (typeof showToast === 'function') showToast(data.error || 'Error al mover a papelera.', 'error');
                }
            })
            .catch(() => { if (typeof showToast === 'function') showToast('Error de conexión', 'error'); });
        };
        if (typeof showConfirm === 'function') {
            showConfirm('Cancelar Turno', '¿Seguro que deseas cancelar y enviar este turno a la papelera?', 'Sí, Cancelar', 'bg-red-600 hover:bg-red-700', doCancel);
        } else if (confirm('¿Seguro que deseas mover este turno a la Papelera?')) {
            doCancel();
        }
    }
};

window.enviarAvisoConfirmacion = function(id, customTurno = null) {
    const t = customTurno || (window.allAppointments || []).find(x => String(x.id) === String(id));
    if (!t) return;
    const rawTel = (t.cliente_celular || t.celular || '').replace(/\D/g, '');
    if (!rawTel) {
        if (typeof showToast === 'function') showToast('El cliente no tiene un celular registrado.', 'error');
        return;
    }
    const tel = rawTel.startsWith('54') ? rawTel : (rawTel.length === 10 ? '549' + rawTel : rawTel);
    const [yyyy, mm, dd] = (t.fecha || '').split('-');
    const fechaFormat = (dd && mm && yyyy) ? `${dd}/${mm}/${yyyy}` : t.fecha;
    const clientName = (t.cliente_nombre || (t.nombre + ' ' + (t.apellido || '')) || 'Cliente').trim();
    const bizName = (window.businessWebConfig && (window.businessWebConfig.nombre_fantasia || window.businessWebConfig.nombre_negocio)) || 'nuestro local';
    
    const msg = `¡Hola ${clientName}! 👋 Te confirmamos que tu turno para *${escapeHtml(t.servicio || '')}* quedó confirmado con éxito para el día *${fechaFormat}* a las *${t.hora} hs* en ${bizName}. ¡Te esperamos!`;
    
    window.open(`https://wa.me/${tel}?text=${encodeURIComponent(msg)}`, '_blank');
};

window.confirmarTurnoAdmin = function(id) {
    const doConfirm = () => {
        return fetch('backend/confirmar_turno.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ id: id })
        })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                if (typeof showToast === 'function') showToast('Turno confirmado exitosamente y agendado', 'success');
                window.cargarAgenda(true);
                if (typeof window.refreshCalendarData === 'function') window.refreshCalendarData();
                
                // Ofrecer de inmediato avisarle al cliente confirmado (y a otros pendientes del mismo horario si hubo)
                const rechazados = Array.isArray(data.otros_pendientes_rechazados) ? data.otros_pendientes_rechazados : [];
                if (data.turno && ((data.turno.celular || data.turno.cliente_celular) || rechazados.length > 0)) {
                    setTimeout(() => {
                        if (typeof window.showConfirmWhatsAppQueueModal === 'function') {
                            window.showConfirmWhatsAppQueueModal(data.turno, rechazados);
                        } else if (typeof showConfirm === 'function') {
                            showConfirm('Avisar al Cliente', `¿Deseas enviar un WhatsApp a ${data.turno.nombre || 'el cliente'} avisándole que ya se le confirmó el turno y que se le espera el día ${data.turno.fecha} a las ${data.turno.hora} hs?`, 'Avisar por WhatsApp', 'bg-emerald-600 hover:bg-emerald-700', () => {
                                window.enviarAvisoConfirmacion(id, data.turno);
                            });
                        }
                    }, 350);
                }
            } else {
                if (typeof showToast === 'function') showToast(data.error || 'No se pudo confirmar el turno.', 'error');
            }
        })
        .catch(() => {
            if (typeof showToast === 'function') showToast('Error de conexión', 'error');
        });
    };

    if (typeof showConfirm === 'function') {
        showConfirm('Confirmar Turno', '¿Agendar y confirmar este turno? Aparecerá como reservado en tu calendario.', 'Confirmar Turno', 'bg-emerald-600 hover:bg-emerald-700', doConfirm);
    } else {
        doConfirm();
    }
};

window._old_confirmarTurnoAdmin_backup = function(id) {
    if (typeof showConfirm === 'function') {
        showConfirm('Confirmar Turno', '¿Agendar y confirmar este turno? Aparecerá como reservado en tu calendario.', 'Confirmar Turno', 'bg-emerald-600 hover:bg-emerald-700', () => {
            return fetch('backend/confirmar_turno.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({ id: id })
            })
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    if (typeof showToast === 'function') showToast('Turno confirmado exitosamente y agendado', 'success');
                    window.cargarAgenda(true);
                    if (typeof window.refreshCalendarData === 'function') window.refreshCalendarData();
                } else {
                    if (typeof showToast === 'function') showToast(data.error || 'No se pudo confirmar el turno.', 'error');
                }
            })
            .catch(() => {
                if (typeof showToast === 'function') showToast('Error de conexión', 'error');
            });
        });
    } else {
        fetch('backend/confirmar_turno.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ id: id })
        })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                if (typeof showToast === 'function') showToast('Turno confirmado exitosamente', 'success');
                window.cargarAgenda(true);
            }
        });
    }
};

window.restaurarTurnoAdmin = function(id) {
    if (typeof showConfirm === 'function') {
        showConfirm('Restaurar Turno', '¿Deseas restaurar este turno y devolverlo a la agenda?', 'Restaurar', 'bg-green-600 hover:bg-green-700', () => {
            return fetch('backend/gestionar_papelera.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'restore', id: id })
            })
            .then(res => res.json())
            .then(data => {
                if(data.success) {
                    if(typeof showToast === 'function') showToast('Turno restaurado exitosamente', 'success');
                    if (typeof window.cargarAgenda === 'function') window.cargarAgenda(true);
                    if (typeof window.refreshCalendarData === 'function') window.refreshCalendarData();
                    if (typeof window.openPapeleraModal === 'function') window.openPapeleraModal();
                } else {
                    if(typeof showToast === 'function') showToast(data.error || 'Error al restaurar.', 'error');
                }
            }).catch(() => { if(typeof showToast === 'function') showToast('Error de conexión', 'error'); });
        });
    }
};

window.eliminarTurnoPermanente = function(id) {
    if (typeof showConfirm === 'function') {
        showConfirm('Eliminar Permanente', '¿Seguro que deseas eliminar este turno definitivamente? Esta acción no se puede deshacer.', 'Eliminar', 'bg-red-600 hover:bg-red-700', () => {
            return fetch('backend/gestionar_papelera.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'delete_permanent', id: id })
            })
            .then(res => res.json())
            .then(data => {
                if(data.success) {
                    if(typeof showToast === 'function') showToast('Turno eliminado permanentemente', 'success');
                    if (typeof window.cargarAgenda === 'function') window.cargarAgenda(true);
                    if (typeof window.refreshCalendarData === 'function') window.refreshCalendarData();
                    if (typeof window.openPapeleraModal === 'function') window.openPapeleraModal();
                } else {
                    if(typeof showToast === 'function') showToast(data.error || 'Error al eliminar.', 'error');
                }
            }).catch(() => { if(typeof showToast === 'function') showToast('Error de conexión', 'error'); });
        });
    }
};

window.vaciarPapeleraCompletamente = function() {
    if (confirm('¿Seguro que deseas vaciar la Papelera por completo? Se eliminarán permanentemente todos los turnos cancelados o borrados.')) {
        fetch('backend/gestionar_papelera.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'empty_trash' })
        })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                if (typeof showToast === 'function') showToast('Papelera vaciada por completo', 'success');
                window.closePapeleraModal();
                if (typeof window.cargarAgenda === 'function') window.cargarAgenda(true);
                if (typeof window.refreshCalendarData === 'function') window.refreshCalendarData();
            }
        });
    }
};

window.openPapeleraModal = function() {
    const modal = document.getElementById('papeleraModal');
    if (!modal) return;
    modal.classList.remove('hidden');
    const container = document.getElementById('papeleraList');
    if (container) container.innerHTML = '<p class="text-center text-slate-400 py-8 text-sm">Cargando papelera...</p>';

    fetch('backend/gestionar_papelera.php')
        .then(res => res.json())
        .then(data => {
            if (data.success && Array.isArray(data.data)) {
                renderPapeleraModalList(data.data);
            } else {
                if (container) container.innerHTML = '<p class="text-center text-red-500 py-8 text-sm">Error al cargar la papelera.</p>';
            }
        });
};

window.closePapeleraModal = function() {
    const modal = document.getElementById('papeleraModal');
    if (modal) modal.classList.add('hidden');
};

function renderPapeleraModalList(list) {
    const container = document.getElementById('papeleraList');
    if (!container) return;
    if (list.length === 0) {
        container.innerHTML = '<div class="p-8 text-center text-sm font-medium text-slate-400 rounded-2xl bg-slate-50 border border-slate-200">No hay turnos en la papelera.</div>';
        return;
    }

    let html = '';
    list.forEach(t => {
        const clienteName = t.cliente_nombre || (t.nombre + ' ' + (t.apellido || ''));
        const celular = t.cliente_celular || t.celular || '';
        const fElim = t.fecha_eliminado ? new Date(t.fecha_eliminado).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) : 'Reciente';

        html += `
            <div class="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 hover:border-slate-300 transition-all">
                <div class="flex-1 min-w-0">
                    <div class="flex items-center gap-2 mb-1">
                        <span class="bg-red-100 text-red-700 text-[10px] font-bold px-2 py-0.5 rounded uppercase">${t.estado}</span>
                        <span class="text-[11px] text-slate-400 font-medium">Movido: ${fElim}</span>
                    </div>
                    <h4 class="font-bold text-slate-900 text-sm sm:text-base line-through opacity-80">${clienteName}</h4>
                    <p class="text-[11px] text-slate-500 font-medium mt-0.5 flex flex-wrap items-center gap-2">
                        <span>📅 ${t.fecha} • ${t.hora} hs</span>
                        <span>✂️ ${escapeHtml(t.servicio || '')} (${window.formatAgendaDuration(window.resolveAgendaTurnoDuration(t))})</span>
                        ${celular ? `<span>📱 ${celular}</span>` : ''}
                    </p>
                </div>
                <div class="flex items-center gap-2 w-full sm:w-auto">
                    <button onclick="window.restaurarTurnoAdmin(${t.id})" class="flex-1 sm:flex-none px-3 py-1.5 bg-green-50 hover:bg-green-100 text-green-700 font-bold rounded-lg text-xs border border-green-200 transition-all flex items-center justify-center gap-1">
                        <span class="material-symbols-outlined text-[15px]">restore</span> Restaurar
                    </button>
                    <button onclick="window.eliminarTurnoPermanente(${t.id})" class="flex-1 sm:flex-none px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 font-bold rounded-lg text-xs border border-red-200 transition-all flex items-center justify-center gap-1" title="Eliminar permanentemente">
                        <span class="material-symbols-outlined text-[15px]">delete_forever</span> Borrar
                    </button>
                </div>
            </div>
        `;
    });
    container.innerHTML = html;
}

document.addEventListener('DOMContentLoaded', () => {
    // ---- Lógica para agenda.html ----
    if (document.getElementById('lista-pendientes')) {
        window.cargarAgenda();

        // Verificar si es usuario demo y ocultar botón de reportar error
        // Siempre verificar con el backend para evitar cache obsoleto
        const btnReport = document.getElementById('btnReportarErrorAgenda');
        if (btnReport) {
            if (sessionStorage.getItem('is_demo_user') === 'true') {
                btnReport.style.display = 'none';
            }
            fetch('backend/perfil.php')
                .then(r => r.json())
                .then(d => {
                    if (!d || !d.success || !d.business) {
                        const errReason = (d && d.error) ? d.error : 'Sin respuesta válida de sesión en agenda';
                        console.error('⚠️ [Error de Carga - Agenda] No se pudo volver a cargar la sesión. Motivo:', errReason);
                        window.location.href = 'login.html';
                        return;
                    }
                    window.currentUserData = d.user;
                    if (d.user && d.user.rol_en_local === 'profesional') {
                        const perms = d.user.permisos || {};
                        const canAgenda = perms.ver_mi_agenda !== undefined ? (parseInt(perms.ver_mi_agenda) === 1 || perms.ver_mi_agenda === true) : 
                                         (perms.agenda !== undefined ? (parseInt(perms.agenda) === 1 || perms.agenda === true) : true);
                        const canAgendaOtros = perms.ver_agenda_otros !== undefined && (parseInt(perms.ver_agenda_otros) === 1 || perms.ver_agenda_otros === true);
                        if (!canAgenda && !canAgendaOtros) {
                            sessionStorage.setItem('agendatina_perm_notice', 'No tienes permisos para acceder a la agenda.');
                            window.location.href = 'dashboard.html';
                            return;
                        }
                    }

                    const isDemo = d.success && d.user && d.user.email && d.user.email.includes('demo');
                    if (isDemo) {
                        btnReport.style.display = 'none';
                        sessionStorage.setItem('is_demo_user', 'true');
                    } else {
                        sessionStorage.removeItem('is_demo_user');
                    }

                    // Guardia de plan: Si el negocio tiene Plan Básico/Simple (no incluye Agenda), redirigir a su calendario
                    const planStr = String(d.business?.plan || 'basico').toLowerCase();
                    const isBasic = planStr.includes('básico') || planStr.includes('basico') || planStr.includes('simple');
                    if (isBasic) {
                        const tipoCal = String(d.config?.tipo_calendario || '').toLowerCase();
                        const calPage = tipoCal === 'semanal' ? 'calendarioSemanal.html' : 'calendarioMensual.html';
                        window.location.replace(calPage + window.location.search);
                        return;
                    }
                }).catch(err => {
                    console.error('⚠️ [Error de Carga - Agenda] Desconexión de red o fallo al volver a cargar información:', err);
                    window.location.href = 'login.html';
                });
        }
    }
});

window.loadMoreHistory = function() {
    const btn = document.getElementById('btnLoadMoreHistory');
    if (btn) {
        btn.innerHTML = `<span class="material-symbols-outlined text-[18px] animate-spin">refresh</span> Cargando...`;
        btn.classList.add('pointer-events-none', 'opacity-70');
    }
    
    window.isLoadingMoreHistory = true;
    
    setTimeout(() => {
        window.historyLimit += 15;
        const currentSearch = document.getElementById('agendaSearchInput') ? document.getElementById('agendaSearchInput').value : '';
        if (window.agendaData) {
            window.renderAgendaTurnos(window.agendaData, currentSearch);
        }
        setTimeout(() => { window.isLoadingMoreHistory = false; }, 50);
    }, 500);
};

window.loadMoreTrash = function() {
    const btn = document.getElementById('btnLoadMoreTrash');
    if (btn) {
        btn.innerHTML = `<span class="material-symbols-outlined text-[18px] animate-spin">refresh</span> Cargando...`;
        btn.classList.add('pointer-events-none', 'opacity-70');
    }
    
    window.isLoadingMoreTrash = true;
    
    setTimeout(() => {
        window.trashLimit += 15;
        const currentSearch = document.getElementById('agendaSearchInput') ? document.getElementById('agendaSearchInput').value : '';
        if (window.agendaData) {
            window.renderAgendaTurnos(window.agendaData, currentSearch);
        }
        setTimeout(() => { window.isLoadingMoreTrash = false; }, 50);
    }, 500);
};

window.switchAgendaTab = function(tab) {
    window.activeAgendaTab = tab;
    
    if (tab === 'retorno' && typeof window.loadClientesRetorno === 'function') {
        window.loadClientesRetorno();
    }
    if (tab === 'papelera') {
        localStorage.removeItem('agendatina_unread_trash');
        const dot = document.getElementById('trashBadgeDot');
        if (dot) dot.classList.add('hidden');
    }
    
    const tabs = {
        proximos: document.getElementById('tabProximos'),
        vencidos: document.getElementById('tabVencidos'),
        historial: document.getElementById('tabHistorial'),
        papelera: document.getElementById('tabPapelera'),
        retorno: document.getElementById('tabRetorno'),
    };
    const panels = {
        proximos: document.getElementById('lista-confirmados'),
        vencidos: document.getElementById('lista-vencidos'),
        historial: document.getElementById('lista-historial'),
        papelera: document.getElementById('lista-eliminados'),
        retorno: document.getElementById('lista-retorno'),
    };

    const activeClass = 'flex-1 sm:flex-none px-4 py-2 text-sm font-extrabold rounded-xl flex items-center justify-center gap-1.5 transition-all bg-white text-slate-900 shadow-xs border border-slate-200/90';
    const inactiveClass = 'flex-1 sm:flex-none px-4 py-2 text-sm font-bold rounded-xl flex items-center justify-center gap-1.5 transition-all text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 border border-transparent';

    Object.keys(tabs).forEach(key => {
        if (!tabs[key]) return;
        tabs[key].className = key === tab ? activeClass : inactiveClass;
    });

    Object.keys(panels).forEach(key => {
        if (!panels[key]) return;
        if (key === tab) panels[key].classList.remove('hidden');
        else panels[key].classList.add('hidden');
    });
};

window.descargarHistorialTurnos = function(btn) {
    const originalHtml = btn.innerHTML;
    btn.innerHTML = '<span class="material-symbols-outlined animate-spin text-[20px]">refresh</span>';
    btn.disabled = true;

    fetch('backend/obtener_agenda.php?historial=1')
    .then(res => res.json())
    .then(data => {
        if (!Array.isArray(data) || data.length === 0) {
            if(typeof showToast === 'function') showToast('No hay turnos en el historial para exportar.', 'error');
            return;
        }
        const headers = ['ID', 'Fecha', 'Hora', 'Cliente', 'Celular', 'Servicio', 'Profesional', 'Estado'];
        const rows = data.map(t => {
            const nombreCliente = t.cliente_nombre || (t.nombre + ' ' + (t.apellido || ''));
            const celular = t.cliente_celular || t.celular || '';
            return [
                t.id, `"${t.fecha}"`, `"${t.hora}"`, `"${nombreCliente.replace(/"/g, '""')}"`,
                `"${celular}"`, `"${(t.servicio || '').replace(/"/g, '""')}"`,
                `"${(t.profesional || '').replace(/"/g, '""')}"`, `"${t.estado || ''}"`
            ].join(',');
        });
        const csvContent = [headers.join(','), ...rows].join('\n');
        const blob = new Blob(["\uFEFF" + csvContent], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement("a");
        const downloadUrl = URL.createObjectURL(blob);
        link.setAttribute("href", downloadUrl);
        link.setAttribute("download", `Historial_Turnos_${new Date().toISOString().split('T')[0]}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        if(typeof showToast === 'function') showToast('Historial descargado con éxito.', 'success');
    })
    .catch(err => { console.error(err); if(typeof showToast === 'function') showToast('Error al descargar el historial.', 'error'); })
    .finally(() => { btn.innerHTML = originalHtml; btn.disabled = false; });
};

// --- Modal Detalle de Clase Grupal / Horario ---
window.openClassDetailModal = function(slotId) {
    if (!window.agendaSlotsMap || !window.agendaSlotsMap[slotId]) {
        // Si no es un slot agrupado pero es un ID de turno individual, abrir modal de turno
        if (typeof window.openEditTurnoModal === 'function') {
            window.openEditTurnoModal(slotId);
        }
        return;
    }

    const slot = window.agendaSlotsMap[slotId];
    const modal = document.getElementById('modalDetalleClase');
    if (!modal) return;

    // Configurar encabezado
    const horaEl = document.getElementById('modalClaseHora');
    const fechaEl = document.getElementById('modalClaseFecha');
    const tituloEl = document.getElementById('modalClaseTitulo');
    const profEl = document.getElementById('modalClaseProfesor');
    const iconEl = document.getElementById('modalClaseIcon');
    const cuposBadge = document.getElementById('modalClaseCuposBadge');
    const totalInscriptos = document.getElementById('modalClaseTotalInscriptos');
    const progressBar = document.getElementById('modalClaseProgressBar');
    const listaAlumnos = document.getElementById('modalClaseListaAlumnos');

    if (horaEl) horaEl.textContent = `${slot.hora} hs`;
    if (fechaEl) fechaEl.textContent = slot.formatFecha || slot.fecha;
    if (tituloEl) tituloEl.textContent = slot.servicio;
    if (profEl) {
        const profName = slot.profesional && slot.profesional !== 'Cualquiera (Sin preferencia)' ? slot.profesional : 'Sin profesor asignado';
        profEl.innerHTML = `<span class="material-symbols-outlined text-[14px]">person</span> <span>${profName}</span>`;
    }
    if (iconEl) iconEl.textContent = slot.icono || 'event_available';

    const total = slot.turnos.length;
    const max = slot.cupo_maximo || 10;
    const pct = Math.min(100, Math.round((total / max) * 100));

    if (cuposBadge) {
        cuposBadge.innerHTML = `<span class="material-symbols-outlined text-[18px] text-purple-600">groups</span> ${total}/${max} cupos ocupados ${total >= max ? '<span class="text-xs bg-rose-100 text-rose-700 px-2 py-0.5 rounded-md font-bold ml-1">¡Clase Completa!</span>' : ''}`;
    }
    if (totalInscriptos) totalInscriptos.textContent = total;
    if (progressBar) {
        progressBar.style.width = `${pct}%`;
        if (pct >= 100) {
            progressBar.className = 'bg-rose-500 h-full rounded-full transition-all';
        } else if (pct >= 75) {
            progressBar.className = 'bg-amber-500 h-full rounded-full transition-all';
        } else {
            progressBar.className = 'bg-gradient-to-r from-purple-500 to-indigo-600 h-full rounded-full transition-all';
        }
    }

    if (listaAlumnos) {
        if (slot.turnos.length === 0) {
            listaAlumnos.innerHTML = `<p class="text-sm text-slate-400 text-center py-6">No hay alumnos inscriptos aún.</p>`;
        } else {
            listaAlumnos.innerHTML = slot.turnos.map(t => {
                const isAttended = typeof window.isTurnoAsistido === 'function' ? window.isTurnoAsistido(t) : (parseInt(t.asistio) === 1 || t.asistio === 'si' || t.asistio === true || t.estado === 'atendido' || t.estado === 'asistio');
                const isNoAsistio = parseInt(t.no_asistio) === 1 || t.no_asistio === 'si' || t.no_asistio === true;
                const asistBtn = isAttended
                    ? `<button onclick="window.toggleAsistenciaTurno('${t.id}', 0); setTimeout(() => window.openClassDetailModal('${slotId}'), 400);" class="text-xs font-black px-3 py-1.5 rounded-xl border border-emerald-300 bg-emerald-100 text-emerald-800 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 transition-all flex items-center gap-1 shadow-xs" title="Asistencia confirmada. Haz clic si el alumno NO asistió"><span class="material-symbols-outlined text-[15px]">check_circle</span> Asistió</button>`
                    : (isNoAsistio
                        ? `<button onclick="window.toggleAsistenciaTurno('${t.id}', 1); setTimeout(() => window.openClassDetailModal('${slotId}'), 400);" class="text-xs font-black px-3 py-1.5 rounded-xl border border-rose-300 bg-rose-50 text-rose-800 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 transition-all flex items-center gap-1 shadow-xs" title="Marcado como que NO asistió. Haz clic para registrar asistencia"><span class="material-symbols-outlined text-[15px]">cancel</span> No asistió</button>`
                        : `<button onclick="window.toggleAsistenciaTurno('${t.id}', 1); setTimeout(() => window.openClassDetailModal('${slotId}'), 400);" class="text-xs font-black px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 transition-all flex items-center gap-1 shadow-xs" title="Marcar si asistió a la clase"><span class="material-symbols-outlined text-[15px]">how_to_reg</span> ¿Asistió?</button>`);

                const alumnoNombre = t.cliente_nombre || (t.nombre + ' ' + (t.apellido || '')) || 'Alumno';
                const alumnoTel = t.cliente_celular || t.celular || '';

                return `
                    <div id="modal-turno-${t.id}" class="p-3 bg-slate-50 border border-slate-200 rounded-2xl flex flex-wrap items-center justify-between gap-3 hover:bg-white hover:border-purple-200 transition-all">
                        <div class="flex items-center gap-3 min-w-0">
                            <div class="w-9 h-9 rounded-xl bg-purple-100 text-purple-700 font-black text-sm flex items-center justify-center shrink-0">
                                ${alumnoNombre.charAt(0).toUpperCase()}
                            </div>
                            <div class="min-w-0">
                                <strong class="text-sm font-black text-slate-800 truncate block">${alumnoNombre}</strong>
                                <div class="text-xs text-slate-500 flex flex-wrap items-center gap-2 mt-0.5">
                                    ${alumnoTel ? `<span class="flex items-center gap-0.5"><span class="material-symbols-outlined text-[13px]">call</span> ${alumnoTel}</span>` : ''}
                                    ${t.metodo_pago ? `<span class="bg-purple-100 text-purple-800 text-[10px] font-black px-2 py-0.5 rounded-md">${t.metodo_pago}</span>` : ''}
                                    ${t.creado_el ? `<span class="text-[10px] text-slate-400">Inscripto: ${t.creado_el.substring(0, 16)}</span>` : ''}
                                </div>
                            </div>
                        </div>
                        <div class="flex items-center gap-1.5 shrink-0">
                            ${asistBtn}
                            <button onclick="window.contactarWhatsApp('${t.id}')" class="text-emerald-600 bg-emerald-50 hover:bg-emerald-100 p-1.5 rounded-xl border border-emerald-200 transition-colors" title="Enviar WhatsApp"><span class="material-symbols-outlined text-[18px]">chat</span></button>
                            <button onclick="window.closeClassDetailModal(); window.openEditTurnoModal('${t.id}');" class="text-slate-500 hover:text-slate-800 p-1.5 rounded-xl hover:bg-slate-100 transition-colors" title="Editar turno"><span class="material-symbols-outlined text-[18px]">edit</span></button>
                            <button onclick="window.cancelarTurnoAdmin('${t.id}'); window.closeClassDetailModal();" class="text-red-500 hover:text-red-700 p-1.5 rounded-xl hover:bg-red-50 transition-colors" title="Cancelar reserva"><span class="material-symbols-outlined text-[18px]">delete</span></button>
                        </div>
                    </div>
                `;
            }).join('');
        }
    }

    modal.classList.remove('hidden');
};

window.closeClassDetailModal = function() {
    const modal = document.getElementById('modalDetalleClase');
    if (modal) modal.classList.add('hidden');
};

// Cerrar modal al presionar ESC o hacer click en el fondo
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        window.closeClassDetailModal();
    }
});
document.addEventListener('click', (e) => {
    const modal = document.getElementById('modalDetalleClase');
    if (modal && !modal.classList.contains('hidden') && e.target === modal) {
        window.closeClassDetailModal();
    }
});

// Auto-scroll y navegación cuando la URL contiene ?date= o ?fecha= o ?focus= (una sola vez, sin superposición de anillos)
function checkUrlNavigationAndFocus() {
    if (window._agendaUrlFocusHandled) return;
    const params = new URLSearchParams(window.location.search);
    const targetDate = params.get('date') || params.get('fecha');
    const focusId = params.get('focus');
    const tabParam = params.get('tab');

    if (!targetDate && !focusId && !tabParam) {
        window._agendaUrlFocusHandled = true;
        return;
    }

    if (tabParam && typeof window.switchAgendaTab === 'function') {
        window.switchAgendaTab(tabParam);
    } else if (targetDate && !focusId && typeof window.switchAgendaTab === 'function') {
        window.switchAgendaTab('proximos');
    }

    if (focusId) {
        const el = document.getElementById('turno-' + focusId) || document.getElementById('slotcard-' + focusId);
        if (el) {
            window._agendaUrlFocusHandled = true;
            setTimeout(() => {
                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                el.classList.add('ring-2', 'ring-primary', 'ring-offset-2', 'transition-all');
                setTimeout(() => {
                    el.classList.remove('ring-2', 'ring-primary', 'ring-offset-2');
                }, 3000);
            }, 300);
            return;
        }
    }

    if (targetDate) {
        const diaEl = document.getElementById('dia-' + targetDate);
        if (diaEl) {
            window._agendaUrlFocusHandled = true;
            setTimeout(() => {
                diaEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
                diaEl.classList.add('ring-2', 'ring-primary/50', 'p-3', 'rounded-2xl', 'bg-primary/5', 'transition-all');
                setTimeout(() => {
                    diaEl.classList.remove('ring-2', 'ring-primary/50', 'p-3', 'bg-primary/5');
                }, 3000);
            }, 300);
        }
    }
}

// Ejecutar check al renderizar
if (!window.origRenderAgendaTurnos) {
    window.origRenderAgendaTurnos = window.renderAgendaTurnos;
    window.renderAgendaTurnos = function() {
        if (typeof window.origRenderAgendaTurnos === 'function') {
            window.origRenderAgendaTurnos.apply(this, arguments);
        }
        checkUrlNavigationAndFocus();
    };
}

// --- Recarga Automática por Eventos ---
window.forceCargarAgenda = function() {
    if (typeof window.cargarAgenda === 'function') {
        window.cargarAgenda(true);
    }
};

window.addEventListener('focus', window.forceCargarAgenda);
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') window.forceCargarAgenda();
});
document.addEventListener('click', (e) => {
    if (e.target.closest('button') || e.target.closest('a')) {
        setTimeout(window.forceCargarAgenda, 350);
    }
});