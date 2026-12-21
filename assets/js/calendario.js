function escapeHtml(str) { if (!str && str !== 0) return ""; return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;"); }
if (!window.escapeHtml) window.escapeHtml = escapeHtml;

window.isCalendarClassTurno = function(t) {
    if (!t) return false;
    return (t.tipo_servicio === 'alumnos') ||
           (parseInt(t.cupo_maximo, 10) > 1) ||
           (t.metodo_pago === 'Pase de Alumno');
};


window.onCalendarServiceTipoChange = function(tipo) {
    const lblCal = document.getElementById('lblCalDestinoCalendario');
    const lblAlu = document.getElementById('lblCalDestinoAlumnos');
    const capInp = document.getElementById('serviceCapacidad');
    const capBox = capInp ? capInp.parentElement : null;

    if (tipo === 'alumnos') {
        if (lblAlu) {
            lblAlu.className = 'flex items-center gap-2 p-2.5 rounded-xl border-2 border-purple-600 bg-purple-50 dark:bg-purple-900/30 cursor-pointer text-xs font-bold text-slate-800 dark:text-slate-100 transition-all';
        }
        if (lblCal) {
            lblCal.className = 'flex items-center gap-2 p-2.5 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer text-xs font-bold text-slate-800 dark:text-slate-100 transition-all';
        }
        if (capBox) capBox.classList.remove('hidden');
        if (capInp && parseInt(capInp.value || 1) <= 1) capInp.value = 10;
    } else {
        if (lblCal) {
            lblCal.className = 'flex items-center gap-2 p-2.5 rounded-xl border-2 border-primary bg-primary/5 cursor-pointer text-xs font-bold text-slate-800 dark:text-slate-100 transition-all';
        }
        if (lblAlu) {
            lblAlu.className = 'flex items-center gap-2 p-2.5 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer text-xs font-bold text-slate-800 dark:text-slate-100 transition-all';
        }
        if (capBox) capBox.classList.add('hidden');
        if (capInp) capInp.value = 1;
    }
};

// backend/js/calendario.js
let negocioSlug = '';
const urlParams = new URLSearchParams(window.location.search);
negocioSlug = urlParams.get('n') || urlParams.get('ruta') || '';
if (!negocioSlug) {
    const pathParts = window.location.pathname.split('/').filter(p => p && !p.includes('.html') && !p.includes('.php'));
    const ignoreDirs = ['backend', 'css', 'js', 'public', 'agendatina', 'pruebas', 'public_html', 'htdocs', 'calendario', 'web', 'calendariomensual', 'calendariosemanal', 'calendario2', 'index', 'dashboard', 'servicios', 'agenda', 'clientes', 'equipo', 'ajustes', 'perfil', 'estadisticas', 'mi-web', 'login', 'registro', 'alumno', 'manual', 'preguntas-frecuentes', 'terminos', 'admin'];
    const validParts = pathParts.filter(p => !ignoreDirs.includes(p.toLowerCase()));
    if (validParts.length > 0) {
        negocioSlug = validParts[validParts.length - 1];
    }
}
if (!negocioSlug) negocioSlug = '';

window.getCalendarAppRoot = function(slug) {
    const pathname = window.location.pathname || '/';
    const cleanSlug = (slug || negocioSlug || '').trim();
    if (cleanSlug) {
        const escaped = cleanSlug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const match = pathname.match(new RegExp('/' + escaped + '(?:/|$)', 'i'));
        if (match) {
            return pathname.slice(0, match.index + 1);
        }
    }
    const routeMatch = pathname.match(/\/(calendarioMensual|calendarioSemanal|calendario|web|dashboard|login)(?:\.html|\.php)?\/?$/i);
    if (routeMatch) {
        return pathname.slice(0, routeMatch.index + 1);
    }
    return pathname.replace(/[^/]*$/, '') || '/';
};

var globalSelectedProfessional = '';
var isPreviewMode = false;
var services = [];
var allAppointments = [];
var teamProfessionals = [];
// Si se accede mediante el enlace público del negocio (?n=tu-negocio o /tu-negocio, salvo demo o ?admin=1), se inicia en modo Cliente
var isPublicClientSlug = Boolean(negocioSlug && !negocioSlug.toLowerCase().startsWith('demo') && urlParams.get('admin') !== '1' && sessionStorage.getItem('agendatina_session') !== 'active');
var isAdmin = !isPublicClientSlug && (sessionStorage.getItem('agendatina_session') === 'active' || (negocioSlug === '') || negocioSlug.toLowerCase().startsWith('demo'));

// Registro estadístico de visitas al calendario (tanto semanal como mensual)
window.registrarVisitaCalendario = function(slug) {
    const s = slug || negocioSlug;
    if (!s || s.toLowerCase().startsWith('demo') || urlParams.get('admin') === '1') return;
    const now = Date.now();
    const lastVisitKey = 'last_visita_cal_' + s;
    const lastVisitTime = parseInt(sessionStorage.getItem(lastVisitKey) || '0', 10);
    // Debounce de 15 segundos para no duplicar en refrescos instantáneos
    if (now - lastVisitTime < 15000) return;
    sessionStorage.setItem(lastVisitKey, String(now));
    try {
        fetch('backend/registrar_vista.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ negocio: s, tipo: 'calendario' })
        }).catch(() => {});
    } catch(e) {}
};

if (negocioSlug && !negocioSlug.toLowerCase().startsWith('demo') && urlParams.get('admin') !== '1') {
    window.registrarVisitaCalendario(negocioSlug);
}

window.hasWebPagePlan = function(planStr) {
    const p = String(planStr || (window.businessWebConfig && window.businessWebConfig.plan) || '').toLowerCase().trim();
    if (!p) return false;
    if (p.includes('basico') || p.includes('básico') || p.includes('simple')) return false;
    return p.includes('profesional') || p.includes('intermedio') || p.includes('premium') || p.includes('completo');
};

// La Papelera en el calendario solo se muestra en el Plan Básico/Simple (los planes Profesional/Intermedio y Premium tienen acceso desde la Agenda Virtual)
window.syncCalendarPapeleraVisibility = function(planStr) {
    const hasAgendaVirtual = window.hasWebPagePlan(planStr);
    const shouldHide = hasAgendaVirtual || (typeof isPreviewMode !== 'undefined' && isPreviewMode);
    const btns = document.querySelectorAll('#btnPapeleraCalendar, #adminControls button[onclick="openPapeleraModal()"], button[onclick="openPapeleraModal()"]');
    btns.forEach(btn => {
        if (shouldHide) {
            btn.classList.add('hidden');
            btn.style.display = 'none';
        } else {
            btn.classList.remove('hidden');
            btn.style.display = '';
        }
    });
};

window.normalizeProfName = function(name) {
    if (!name || typeof name !== 'string') return '';
    return name.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, "");
};

window.isSameProf = function(profA, profB) {
    if (!profA || !profB) return false;
    const a = window.normalizeProfName(profA);
    const b = window.normalizeProfName(profB);
    if (!a || !b) return false;
    if (a === b) return true;
    
    const aParts = a.split(/\s+/).filter(Boolean);
    const bParts = b.split(/\s+/).filter(Boolean);
    if (aParts.length === 0 || bParts.length === 0) return false;
    
    // Si tienen el mismo primer nombre:
    if (aParts[0] === bParts[0]) {
        // Si al menos uno solo tiene el primer nombre (ej: "Marcos" y "Marcos Gómez"), son la misma persona
        if (aParts.length === 1 || bParts.length === 1) return true;
        // Si ambos tienen apellido(s), deben coincidir
        return aParts.slice(1).join(' ') === bParts.slice(1).join(' ');
    }
    return false;
};

let cal_currentDate = new Date();
let cal_selectedDate = null;
let cal_selectedTime = null;
let cal_availableTimes = [];
let cal_bookedSlots = {};

window.getStartOfWeek = function(d, startDay) {
    if (startDay === undefined || startDay === null) {
        const confVal = window.businessWebConfig?.primer_dia_semana;
        startDay = (confVal !== undefined && confVal !== null) ? parseInt(confVal) : 1;
    } else {
        startDay = parseInt(startDay);
    }
    const date = new Date(d);
    date.setHours(0, 0, 0, 0);
    const day = date.getDay();
    let diff;
    if (startDay === 0) {
        diff = -day;
    } else {
        diff = (day === 0 ? -6 : 1 - day);
    }
    date.setDate(date.getDate() + diff);
    return date;
};

window.getWeekMajorityMonthDate = function(startDate) {
    if (!startDate) return new Date();
    const monthCounts = {};
    let maxCount = 0;
    let majorityDate = startDate;

    for (let i = 0; i < 7; i++) {
        const d = new Date(startDate);
        d.setDate(startDate.getDate() + i);
        const key = `${d.getFullYear()}-${d.getMonth()}`;
        monthCounts[key] = (monthCounts[key] || 0) + 1;
        if (monthCounts[key] > maxCount) {
            maxCount = monthCounts[key];
            majorityDate = d;
        }
    }
    return majorityDate;
};

// Variables exclusivas calendario semanal
let weekStartDate = window.getStartOfWeek(new Date());
let weeklySelectedService = null;
let weeklySelectedProf = null;
let cal2_selectedDate = null;
let cal2_selectedTime = null;

window.getActiveCalendarServiceObj = function(explicitServiceName = null, explicitProfName = null) {
    if (typeof services === 'undefined' || !Array.isArray(services) || services.length === 0) return null;
    let sName = explicitServiceName;
    if (!sName) {
        if (typeof adminWeeklySelectedService !== 'undefined' && adminWeeklySelectedService && adminWeeklySelectedService !== 'todos') sName = adminWeeklySelectedService;
        else if (typeof weeklySelectedService !== 'undefined' && weeklySelectedService && weeklySelectedService !== 'todos') sName = weeklySelectedService;
        else if (document.getElementById('serviceSelect')?.value) sName = document.getElementById('serviceSelect').value;
        else if (document.getElementById('manualServicio')?.value) sName = document.getElementById('manualServicio').value;
    }
    if (!sName) return null;
    const cleanS = String(sName).trim().toLowerCase();
    const pName = explicitProfName || (typeof adminWeeklySelectedProf !== 'undefined' && adminWeeklySelectedProf) || (typeof globalSelectedProfessional !== 'undefined' && globalSelectedProfessional) || null;
    const cleanP = (pName && pName !== 'columnas' && pName !== 'Cualquiera (Sin preferencia)' && pName !== 'Cualquiera' && pName !== 'todos')
        ? String(pName).trim().toLowerCase()
        : null;
    if (cleanP) {
        const exact = services.find(s => String(s.nombre || '').trim().toLowerCase() === cleanS && String(s.profesional || '').trim().toLowerCase() === cleanP);
        if (exact) return exact;
    }
    return services.find(s => String(s.nombre || '').trim().toLowerCase() === cleanS) || null;
};

window.getDayScheduleTramos = function(dateOrDateStr, serviceOverride = null) {
    if (!dateOrDateStr) {
        let openStr = window.businessWebConfig?.hora_apertura || '09:00';
        let closeStr = window.businessWebConfig?.hora_cierre || '18:00';
        let [oH, oM] = openStr.split(':').map(Number);
        let [cH, cM] = closeStr.split(':').map(Number);
        if (isNaN(oH)) oH = 9; if (isNaN(oM)) oM = 0;
        if (isNaN(cH)) cH = 18; if (isNaN(cM)) cM = 0;
        return { isClosed: false, tramos: [{ start: oH * 60 + oM, end: cH * 60 + cM }] };
    }

    let dObj = null;
    if (typeof dateOrDateStr === 'string') {
        const cleanDateStr = dateOrDateStr.includes('T') ? dateOrDateStr.split('T')[0] : dateOrDateStr;
        dObj = new Date(cleanDateStr + 'T00:00:00');
    } else if (dateOrDateStr instanceof Date) {
        dObj = dateOrDateStr;
    }

    if (!dObj || isNaN(dObj.getTime())) {
        let openStr = window.businessWebConfig?.hora_apertura || '09:00';
        let closeStr = window.businessWebConfig?.hora_cierre || '18:00';
        let [oH, oM] = openStr.split(':').map(Number);
        let [cH, cM] = closeStr.split(':').map(Number);
        if (isNaN(oH)) oH = 9; if (isNaN(oM)) oM = 0;
        if (isNaN(cH)) cH = 18; if (isNaN(cM)) cM = 0;
        return { isClosed: false, tramos: [{ start: oH * 60 + oM, end: cH * 60 + cM }] };
    }

    const dayOfWeek = dObj.getDay(); // 0: Dom, 1: Lun, ..., 6: Sab
    const numKey = String(dayOfWeek);
    const dayNames = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
    const dayNamesAcc = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
    const dayShorts = ['dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab'];

    let hDet = {};
    let isServiceSpecificSchedule = false;
    const activeSvc = serviceOverride || (typeof window.getActiveCalendarServiceObj === 'function' ? window.getActiveCalendarServiceObj() : null);
    if (activeSvc && activeSvc.horarios_especificos_json) {
        try {
            const hSpec = typeof activeSvc.horarios_especificos_json === 'string'
                ? JSON.parse(activeSvc.horarios_especificos_json)
                : activeSvc.horarios_especificos_json;
            if (hSpec && typeof hSpec === 'object' && Object.keys(hSpec).length > 0) {
                hDet = hSpec;
                isServiceSpecificSchedule = true;
            }
        } catch(e) {}
    }

    if (!isServiceSpecificSchedule && window.businessWebConfig?.horarios_detallados_json) {
        try {
            hDet = typeof window.businessWebConfig.horarios_detallados_json === 'string'
                ? JSON.parse(window.businessWebConfig.horarios_detallados_json)
                : window.businessWebConfig.horarios_detallados_json;
        } catch(e) { hDet = {}; }
    }

    let diaData = null;
    if (hDet && typeof hDet === 'object' && Object.keys(hDet).length > 0) {
        if (hDet[numKey] !== undefined) diaData = hDet[numKey];
        else if (dayNames[dayOfWeek] && hDet[dayNames[dayOfWeek]] !== undefined) diaData = hDet[dayNames[dayOfWeek]];
        else if (dayNamesAcc[dayOfWeek] && hDet[dayNamesAcc[dayOfWeek]] !== undefined) diaData = hDet[dayNamesAcc[dayOfWeek]];
        else if (dayShorts[dayOfWeek] && hDet[dayShorts[dayOfWeek]] !== undefined) diaData = hDet[dayShorts[dayOfWeek]];
    }

    if (isServiceSpecificSchedule && (diaData === null || diaData === undefined)) {
        return { isClosed: true, tramos: [], hasCustomTramos: true, isServiceSpecificSchedule: true };
    }

    // 1. Si el día está definido explícitamente en horarios detallados
    if (diaData !== null && diaData !== undefined) {
        if (diaData.activo === false || diaData.activo === 0 || diaData.activo === '0') {
            return { isClosed: true, tramos: [], hasCustomTramos: true, isServiceSpecificSchedule };
        }
        if (Array.isArray(diaData.tramos) && diaData.tramos.length > 0) {
            const parsedTramos = diaData.tramos.map(t => {
                let [sh, sm] = (t.inicio || '09:00').split(':').map(Number);
                let [eh, em] = (t.fin || '18:00').split(':').map(Number);
                if (isNaN(sh)) sh = 9; if (isNaN(sm)) sm = 0;
                if (isNaN(eh)) eh = 18; if (isNaN(em)) em = 0;
                return { start: sh * 60 + sm, end: eh * 60 + em };
            }).filter(t => t.start < t.end);

            if (parsedTramos.length > 0) {
                parsedTramos.sort((a, b) => a.start - b.start);
                return { isClosed: false, tramos: parsedTramos, hasCustomTramos: true, isServiceSpecificSchedule };
            }
        }
        if (isServiceSpecificSchedule) {
            return { isClosed: true, tramos: [], hasCustomTramos: true, isServiceSpecificSchedule: true };
        }
    }

    // 2. Si no está en horarios detallados, comprobar días de trabajo configurados
    let diasTrabajo = window.businessWebConfig?.dias_trabajo;
    if (diasTrabajo === undefined || diasTrabajo === null || diasTrabajo === '') diasTrabajo = '1,2,3,4,5,6';
    const workingDays = String(diasTrabajo).split(',').map(Number);
    if (!workingDays.includes(dayOfWeek)) {
        return { isClosed: true, tramos: [], hasCustomTramos: false };
    }

    // 3. Obtener horarios de apertura y cierre generales
    let openStr = window.businessWebConfig?.hora_apertura || '09:00';
    let closeStr = window.businessWebConfig?.hora_cierre || '18:00';
    let [oH, oM] = openStr.split(':').map(Number);
    let [cH, cM] = closeStr.split(':').map(Number);
    if (isNaN(oH)) oH = 9; if (isNaN(oM)) oM = 0;
    if (isNaN(cH)) cH = 18; if (isNaN(cM)) cM = 0;
    const startMins = oH * 60 + oM;
    const endMins = cH * 60 + cM;

    let bStartStr = window.businessWebConfig?.hora_descanso_inicio || '';
    let bEndStr = window.businessWebConfig?.hora_descanso_fin || '';
    let bStartMins = -1, bEndMins = -1;
    if (bStartStr && bEndStr) {
        let [bSH, bSM] = bStartStr.split(':').map(Number);
        let [bEH, bEM] = bEndStr.split(':').map(Number);
        if (!isNaN(bSH) && !isNaN(bEH)) {
            bStartMins = bSH * 60 + bSM;
            bEndMins = bEH * 60 + bEM;
        }
    }

    // Si tiene descanso válido entre la apertura y el cierre
    if (bStartMins > startMins && bEndMins < endMins && bStartMins < bEndMins) {
        return {
            isClosed: false,
            tramos: [
                { start: startMins, end: bStartMins },
                { start: bEndMins, end: endMins }
            ],
            hasCustomTramos: false
        };
    }

    return { isClosed: false, tramos: [{ start: startMins, end: endMins }], hasCustomTramos: false };
};

window.getBreakTimes = function(dateOrDateStr = null) {
    let breaks = [];
    let resolvedDate = dateOrDateStr;
    if (!resolvedDate) {
        if (typeof cal_selectedDate !== 'undefined' && cal_selectedDate) {
            resolvedDate = (typeof toYYYYMMDD === 'function') ? toYYYYMMDD(cal_selectedDate) : cal_selectedDate;
        } else if (typeof cal2_selectedDate !== 'undefined' && cal2_selectedDate) {
            resolvedDate = (typeof toYYYYMMDD === 'function') ? toYYYYMMDD(cal2_selectedDate) : cal2_selectedDate;
        }
    }

    if (resolvedDate) {
        const sched = window.getDayScheduleTramos(resolvedDate);
        // Si el día tiene tramos configurados específicamente en horarios_detallados_json:
        if (sched.hasCustomTramos) {
            // Los descansos son ÚNICAMENTE los intervalos libres entre tramos de atención
            if (sched.tramos && sched.tramos.length > 1) {
                for (let i = 0; i < sched.tramos.length - 1; i++) {
                    let cur = sched.tramos[i].end;
                    let nextStart = sched.tramos[i + 1].start;
                    while (cur < nextStart) {
                        let h = Math.floor(cur / 60).toString().padStart(2, '0');
                        let m = (cur % 60).toString().padStart(2, '0');
                        breaks.push(`${h}:${m}`);
                        cur += 5;
                    }
                }
            }
            // NO evaluar descanso general si el día tiene sus propios tramos
            return breaks;
        }
    }

    let breakStart = window.businessWebConfig?.hora_descanso_inicio || '';
    let breakEnd = window.businessWebConfig?.hora_descanso_fin || '';
    if (breakStart && breakEnd) {
        let [bSH, bSM] = breakStart.split(':').map(Number);
        let [bEH, bEM] = breakEnd.split(':').map(Number);
        if (!isNaN(bSH) && !isNaN(bEH) && (bSH * 60 + bSM < bEH * 60 + bEM)) {
            let cur = bSH * 60 + bSM;
            let end = bEH * 60 + bEM;
            while (cur < end) {
                let h = Math.floor(cur / 60).toString().padStart(2, '0');
                let m = (cur % 60).toString().padStart(2, '0');
                breaks.push(`${h}:${m}`);
                cur += 5;
            }
        }
    }
    return breaks;
};

window.isTimeInBreak = function(timeStr, dateOrDateStr = null) {
    if (!timeStr) return false;
    const [h, m] = timeStr.split(':').map(Number);
    if (isNaN(h) || isNaN(m)) return false;
    const curMins = h * 60 + m;

    let resolvedDate = dateOrDateStr;
    if (!resolvedDate) {
        if (typeof cal_selectedDate !== 'undefined' && cal_selectedDate) {
            resolvedDate = (typeof toYYYYMMDD === 'function') ? toYYYYMMDD(cal_selectedDate) : cal_selectedDate;
        } else if (typeof cal2_selectedDate !== 'undefined' && cal2_selectedDate) {
            resolvedDate = (typeof toYYYYMMDD === 'function') ? toYYYYMMDD(cal2_selectedDate) : cal2_selectedDate;
        }
    }

    if (resolvedDate) {
        const sched = window.getDayScheduleTramos(resolvedDate);
        if (sched.isClosed) return true;
        if (sched.tramos && sched.tramos.length > 0) {
            // Si el horario cae dentro de CUALQUIERA de los tramos de atención abiertos, NUNCA es descanso
            const inAnyTramo = sched.tramos.some(t => curMins >= t.start && curMins < t.end);
            if (inAnyTramo) return false;
            // Si tiene tramos personalizados y cae fuera de todos, está fuera del horario de atención
            if (sched.hasCustomTramos) return true;
        }
    }

    // Solo si el negocio no tiene tramos configurados para ese día, evaluar el descanso general tradicional
    let breakStart = window.businessWebConfig?.hora_descanso_inicio || '';
    let breakEnd = window.businessWebConfig?.hora_descanso_fin || '';
    if (!breakStart || !breakEnd) return false;
    let [sH, sM] = breakStart.split(':').map(Number);
    let [eH, eM] = breakEnd.split(':').map(Number);
    if (isNaN(sH) || isNaN(eH)) return false;
    let bS = sH * 60 + sM;
    let bE = eH * 60 + eM;
    return curMins >= bS && curMins < bE;
};

window.isWorkingDay = function(date) {
    const sched = window.getDayScheduleTramos(date);
    return !sched.isClosed && sched.tramos.length > 0;
};

function getServiceDuration(serviceName = null, profName = null) {
    if (typeof services === 'undefined' || !Array.isArray(services) || services.length === 0) return 30;
    
    let match = null;
    const cleanName = serviceName ? String(serviceName).trim().toLowerCase() : null;
    const cleanProf = (profName && profName !== 'Cualquiera (Sin preferencia)' && profName !== 'Cualquiera' && profName !== 'columnas') 
        ? String(profName).trim().toLowerCase() 
        : null;

    if (cleanName && cleanProf) {
        match = services.find(s => String(s.nombre || '').trim().toLowerCase() === cleanName && String(s.profesional || '').trim().toLowerCase() === cleanProf);
    }
    if (!match && cleanName) {
        match = services.find(s => String(s.nombre || '').trim().toLowerCase() === cleanName);
    }
    if (!match && !cleanName) {
        const candidateServices = cleanProf
            ? services.filter(s => String(s.profesional || '').trim().toLowerCase() === cleanProf)
            : services;
        const list = (candidateServices && candidateServices.length > 0) ? candidateServices : services;
        const durations = list.map(s => parseInt(s.duracion || s.duracion_minutos, 10)).filter(d => !isNaN(d) && d > 0);
        if (durations.length > 0) {
            return Math.max(...durations);
        }
    }
    if (!match && cleanProf) {
        match = services.find(s => String(s.profesional || '').trim().toLowerCase() === cleanProf);
    }
    if (!match && services.length > 0) {
        match = services[0];
    }

    if (match) {
        const dur = parseInt(match.duracion || match.duracion_minutos, 10);
        if (!isNaN(dur) && dur > 0) return dur;
    }
    return 30;
}

function isSlotAvailableForDuration(dateString, timeStr, durationMin, capacity, baseOcupadas, isToday, slotDate) {
    if (!timeStr) return false;
    
    // 1. Obtener los tramos de apertura para este día específico
    const sched = window.getDayScheduleTramos(dateString || slotDate);
    if (sched.isClosed || !sched.tramos || sched.tramos.length === 0) return false;

    if (baseOcupadas.includes('blocked_day')) return false;
    
    // Si hay un profesional específico filtrado y ese profesional tiene el día bloqueado
    const isSpecificProf = (typeof globalSelectedProfessional !== 'undefined' && globalSelectedProfessional && globalSelectedProfessional !== 'columnas' && globalSelectedProfessional !== 'Cualquiera (Sin preferencia)' && globalSelectedProfessional !== 'Cualquiera');
    if (isSpecificProf && baseOcupadas.includes('blocked_day_prof')) return false;
    
    const now = new Date();
    const minAdvance = parseInt(window.businessWebConfig?.anticipacion_turno_min || 0, 10) || 0;
    if (isToday && slotDate) {
        if (minAdvance > 0) {
            if (slotDate.getTime() < (now.getTime() + (minAdvance * 60000))) return false;
        } else {
            if (now.getTime() > (slotDate.getTime() + 59999)) return false;
        }
    }
    
    const [h, m] = timeStr.split(':').map(Number);
    if (isNaN(h) || isNaN(m)) return false;
    const startMins = h * 60 + m;
    const dur = Math.max(15, parseInt(durationMin, 10) || 30);
    const endMins = startMins + dur;
    const bufferMins = Math.max(0, parseInt(window.businessWebConfig?.tiempo_entre_turnos, 10) || 0);
    const endMinsWithBuffer = endMins + bufferMins;

    // VALIDACIÓN CLAVE: El servicio debe entrar completamente dentro de al menos un tramo de atención de este día
    const fitsInTramo = sched.tramos.some(t => startMins >= t.start && endMins <= t.end);
    if (!fitsInTramo) return false;
    
    // MODO UNIÓN DE PROFESIONALES: Si no hay profesional específico seleccionado (Todos los profesionales o Cualquiera)
    const bookedDetails = (dateString && cal_bookedSlots['_details'] && cal_bookedSlots['_details'][dateString]) ? cal_bookedSlots['_details'][dateString] : null;
    const uniqueProfs = typeof getUniqueProfessionals === 'function' ? getUniqueProfessionals() : [];
    
    if (!isSpecificProf && uniqueProfs && uniqueProfs.length > 1 && bookedDetails) {
        const hasAnyProfAvailable = uniqueProfs.some(profName => {
            const cleanP = String(profName).trim().toLowerCase();
            const profBookings = bookedDetails.filter(b => {
                if (b.cupo_maximo > 1) return false;
                if (!b.profesional || b.profesional === 'Cualquiera (Sin preferencia)' || b.profesional === '') return true;
                return String(b.profesional).trim().toLowerCase() === cleanP;
            });
            const overlaps = profBookings.some(b => {
                const bStart = b.startMins;
                const bEnd = b.endMins;
                const bEndWithBuf = (b.endMinsWithBuffer !== undefined) ? b.endMinsWithBuffer : (b.endMins + bufferMins);
                return Math.max(startMins, bStart) < Math.min(endMinsWithBuffer, bEndWithBuf);
            });
            return !overlaps;
        });
        
        if (hasAnyProfAvailable) return true;
        const cap = parseInt(capacity, 10) || 1;
        if (cap <= 1) return false;
    }

    if (isSpecificProf && bookedDetails) {
        const cleanP = String(globalSelectedProfessional).trim().toLowerCase();
        const profBookings = bookedDetails.filter(b => {
            if (b.cupo_maximo > 1) return false;
            if (!b.profesional || b.profesional === 'Cualquiera (Sin preferencia)' || b.profesional === '') return true;
            return (typeof window.isSameProf === 'function')
                ? window.isSameProf(b.profesional, globalSelectedProfessional)
                : String(b.profesional).trim().toLowerCase() === cleanP;
        });
        const overlaps = profBookings.some(b => {
            const bStart = b.startMins;
            const bEndWithBuf = (b.endMinsWithBuffer !== undefined) ? b.endMinsWithBuffer : (b.endMins + bufferMins);
            return Math.max(startMins, bStart) < Math.min(endMinsWithBuffer, bEndWithBuf);
        });
        const cap = parseInt(capacity, 10) || 1;
        if (cap <= 1) return !overlaps;
    }

    // Negocio de un solo profesional (o sin filtro de profesional) con detalles exactos al minuto
    if (!isSpecificProf && bookedDetails && (!uniqueProfs || uniqueProfs.length <= 1)) {
        const cap = parseInt(capacity, 10) || 1;
        if (cap <= 1) {
            const singleBookings = bookedDetails.filter(b => !(b.cupo_maximo > 1));
            const overlaps = singleBookings.some(b => {
                const bStart = b.startMins;
                const bEndWithBuf = (b.endMinsWithBuffer !== undefined) ? b.endMinsWithBuffer : (b.endMins + bufferMins);
                return Math.max(startMins, bStart) < Math.min(endMinsWithBuffer, bEndWithBuf);
            });
            return !overlaps;
        }
    }
    
    const cap = parseInt(capacity, 10) || 1;
    for (let curMins = startMins; curMins < endMins; curMins += 15) {
        const curH = Math.floor(curMins / 60).toString().padStart(2, '0');
        const curM = (curMins % 60).toString().padStart(2, '0');
        const subSlotStr = `${curH}:${curM}`;
        
        const countTaken = baseOcupadas.filter(t => t.substring(0, 5) === subSlotStr).length;
        if (countTaken >= cap) return false;
    }
    
    return true;
}

function getSlotStatus(dateString, timeStr, durationMin, capacity, baseOcupadas, isToday, slotDate, isPastDay) {
    const now = new Date();
    const minAdvance = parseInt(window.businessWebConfig?.anticipacion_turno_min || 0, 10) || 0;
    
    // 1. Determinar si el horario es viejo / pasado (hasta el minuto exacto si no hay anticipación mínima)
    const isPastSlot = isPastDay || (slotDate && (
        minAdvance > 0
            ? slotDate.getTime() < (now.getTime() + (minAdvance * 60000))
            : (isToday && now.getTime() > (slotDate.getTime() + 59999))
    ));

    // 2. Determinar si tiene cupo disponible (ignorando hora actual)
    const hasCapacity = isSlotAvailableForDuration(dateString, timeStr, durationMin, capacity, baseOcupadas, false, null);

    if (isPastSlot) {
        return {
            available: false,
            isPast: true,
            isBooked: false,
            isFull: !hasCapacity,
            status: 'pasado',
            label: 'Pasado'
        };
    }

    if (!hasCapacity) {
        // Determinar si está ocupado por una reserva real (mostrar "Reservado") vs. fuera de rango/descanso ("No disponible")
        let isBooked = false;
        const cleanTime = String(timeStr || '').substring(0, 5);
        if (Array.isArray(baseOcupadas) && baseOcupadas.some(t => String(t || '').substring(0, 5) === cleanTime)) {
            isBooked = true;
        } else if (cal_bookedSlots && cal_bookedSlots['_details'] && Array.isArray(cal_bookedSlots['_details'][dateString])) {
            const parts = cleanTime.split(':').map(Number);
            if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
                const startM = parts[0] * 60 + parts[1];
                const endM = startM + (parseInt(durationMin, 10) || 30);
                const bufM = Math.max(0, parseInt(window.businessWebConfig?.tiempo_entre_turnos, 10) || 0);
                isBooked = cal_bookedSlots['_details'][dateString].some(b => {
                    if (!b) return false;
                    return startM < (b.endMins + bufM) && (endM + bufM) > b.startMins;
                });
            }
        }
        return {
            available: false,
            isPast: false,
            isBooked: isBooked,
            isFull: true,
            status: isBooked ? 'reservado' : 'no_disponible',
            label: isBooked ? 'Reservado' : 'No disponible'
        };
    }

    return {
        available: true,
        isPast: false,
        isBooked: false,
        isFull: false,
        status: 'disponible',
        label: 'Disponible'
    };
}

function formatDuracionText(minutosRaw) {
    const min = parseInt(minutosRaw, 10) || 0;
    if (min <= 0) return '15 min';
    const h = Math.floor(min / 60);
    const m = min % 60;
    if (h > 0 && m > 0) return `${h} h ${m} min`;
    if (h > 0 && m === 0) return h === 1 ? '1 hora' : `${h} horas`;
    return `${m} min`;
}

function computeDynamicTimeSlotsForDate(dateStr, profName = null, servDuration = 30, servCapacidad = 1, startStr = null, endStr = null, serviceOverride = null) {
    const sched = window.getDayScheduleTramos(dateStr, serviceOverride);
    if (sched.isClosed || !sched.tramos || sched.tramos.length === 0) {
        return [];
    }

    const tramos = sched.tramos;
    const dur = Math.max(15, parseInt(servDuration, 10) || 30);
    const cap = Math.max(1, parseInt(servCapacidad, 10) || 1);

    const isServMode = (window.businessWebConfig?.intervalo_turnos === 'servicio' || !window.businessWebConfig?.intervalo_turnos);
    const modoReservas = window.businessWebConfig?.modo_reservas || 'libre';
    let turnosSimultaneos = window.businessWebConfig?.turnos_simultaneos || 'no';
    if (modoReservas === 'cupos_alumnos') {
        turnosSimultaneos = 'si';
    }
    const isSingleSlotMode = (turnosSimultaneos === 'no' && cap <= 1);

    const bookedDetails = (dateStr && cal_bookedSlots['_details'] && cal_bookedSlots['_details'][dateStr]) ? cal_bookedSlots['_details'][dateStr] : [];
    
    const activeProf = profName || (typeof globalSelectedProfessional !== 'undefined' ? globalSelectedProfessional : '');
    const isUnionMode = (!activeProf || activeProf === 'Cualquiera (Sin preferencia)' || activeProf === 'Cualquiera' || activeProf === 'columnas') && (typeof getUniqueProfessionals === 'function' && getUniqueProfessionals().length > 1);
    const teamProfs = isUnionMode ? getUniqueProfessionals() : [];

    const relevantBookings = bookedDetails.filter(b => {
        if (b.cupo_maximo > 1) return false;
        if (!activeProf || activeProf === 'Cualquiera (Sin preferencia)' || activeProf === 'Cualquiera' || activeProf === 'columnas') return true;
        if (!b.profesional || b.profesional === 'Cualquiera (Sin preferencia)' || b.profesional === '') return true;
        return String(b.profesional).trim().toLowerCase() === String(activeProf).trim().toLowerCase();
    }).sort((a, b) => a.startMins - b.startMins);

    const availableSlots = [];
    const bufferMins = Math.max(0, parseInt(window.businessWebConfig?.tiempo_entre_turnos, 10) || 0);
    const step = isServMode ? (dur + bufferMins) : ((parseInt(window.businessWebConfig?.intervalo_turnos, 10) || 30) + bufferMins);
    const effectiveIsAdminView = (typeof isAdmin !== 'undefined' && isAdmin) && !(typeof isPreviewMode !== 'undefined' && isPreviewMode);

    // Helper: dado un tramo [start, end] y una lista de bloqueos ocupados, calcula los huecos libres reales
    // y genera bloques consecutivos del tamaño del servicio elegido (dur + bufferMins)
    const addSlotsFromFreeGaps = (tramo, bookingsList) => {
        const intervals = [];
        (bookingsList || []).forEach(b => {
            if (b.startMins === undefined) return;
            const bStart = b.startMins;
            const bEnd = (b.endMinsWithBuffer !== undefined)
                ? b.endMinsWithBuffer
                : ((b.endMins !== undefined ? b.endMins : (bStart + 30)) + bufferMins);
            if (bEnd <= tramo.start || bStart >= tramo.end) return;
            intervals.push({
                start: Math.max(tramo.start, bStart),
                end: Math.min(tramo.end, bEnd)
            });
        });

        intervals.sort((a, b) => a.start - b.start);
        const merged = [];
        intervals.forEach(iv => {
            if (merged.length === 0 || iv.start > merged[merged.length - 1].end) {
                merged.push({ start: iv.start, end: iv.end });
            } else {
                merged[merged.length - 1].end = Math.max(merged[merged.length - 1].end, iv.end);
            }
        });

        const freeGaps = [];
        let cursor = tramo.start;
        merged.forEach(iv => {
            if (iv.start > cursor) {
                freeGaps.push({ start: cursor, end: iv.start });
            }
            cursor = Math.max(cursor, iv.end);
        });
        if (cursor < tramo.end) {
            freeGaps.push({ start: cursor, end: tramo.end });
        }

        freeGaps.forEach(gap => {
            let curMins = gap.start;
            while (curMins + dur <= gap.end) {
                const curH = Math.floor(curMins / 60).toString().padStart(2, '0');
                const curM = (curMins % 60).toString().padStart(2, '0');
                const timeSlot = `${curH}:${curM}`;
                if (!availableSlots.includes(timeSlot)) {
                    availableSlots.push(timeSlot);
                }
                curMins += (dur + bufferMins);
            }
        });
    };

    if (isServMode && cap <= 1) {
        // Generación inteligente por huecos libres reales del tamaño del servicio elegido
        tramos.forEach(tramo => {
            if (isUnionMode && teamProfs.length > 1) {
                teamProfs.forEach(profItem => {
                    const cleanP = String(profItem).trim().toLowerCase();
                    const profBookings = bookedDetails.filter(b => {
                        if (b.cupo_maximo > 1) return false;
                        if (!b.profesional || b.profesional === 'Cualquiera (Sin preferencia)' || b.profesional === '') return true;
                        return (typeof window.isSameProf === 'function')
                            ? window.isSameProf(b.profesional, profItem)
                            : String(b.profesional).trim().toLowerCase() === cleanP;
                    });
                    addSlotsFromFreeGaps(tramo, profBookings);
                });
            } else {
                addSlotsFromFreeGaps(tramo, relevantBookings);
            }
        });
    } else {
        tramos.forEach(tramo => {
            let curMins = tramo.start;

            while (curMins + dur <= tramo.end) {
                const curH = Math.floor(curMins / 60).toString().padStart(2, '0');
                const curM = (curMins % 60).toString().padStart(2, '0');
                const timeSlot = `${curH}:${curM}`;

                if (!availableSlots.includes(timeSlot)) {
                    availableSlots.push(timeSlot);
                }
                curMins += step;
            }
        });
    }

    // Incluir también los inicios de turnos agendados en vista Admin (y en modo fijo/cupos) para que nunca se oculten reservas existentes
    if ((effectiveIsAdminView || !isServMode || cap > 1) && relevantBookings && relevantBookings.length > 0) {
        relevantBookings.forEach(b => {
            if (b.startMins !== undefined) {
                const fallsInBusinessHours = tramos.some(tr => b.startMins >= tr.start && b.startMins < tr.end);
                if (fallsInBusinessHours) {
                    const curH = Math.floor(b.startMins / 60).toString().padStart(2, '0');
                    const curM = (b.startMins % 60).toString().padStart(2, '0');
                    const bTime = `${curH}:${curM}`;
                    if (!availableSlots.includes(bTime)) {
                        availableSlots.push(bTime);
                    }
                }
            }
        });
    }

    availableSlots.sort((a, b) => a.localeCompare(b));
    return availableSlots;
}

function generateTimeSlots(startStr = null, endStr = null, interval = null, targetDateStr = null, targetProfName = null) {
    const dateStr = targetDateStr || (typeof cal_selectedDate !== 'undefined' && cal_selectedDate ? toYYYYMMDD(cal_selectedDate) : (typeof cal2_selectedDate !== 'undefined' && cal2_selectedDate ? toYYYYMMDD(cal2_selectedDate) : null));
    const profName = targetProfName || (typeof adminWeeklySelectedProf !== 'undefined' && adminWeeklySelectedProf) || (typeof globalSelectedProfessional !== 'undefined' && globalSelectedProfessional) || null;

    const selectedServName = (typeof adminWeeklySelectedService !== 'undefined' && adminWeeklySelectedService && adminWeeklySelectedService !== 'todos') 
        || (typeof weeklySelectedService !== 'undefined' && weeklySelectedService && weeklySelectedService !== 'todos') 
        || (document.getElementById('serviceSelect')?.value) 
        || (document.getElementById('manualServicio')?.value);

    let selectedDuration = 30;
    let selectedCapacidad = 1;

    if (selectedServName) {
        selectedDuration = getServiceDuration(selectedServName, profName);
        const matchingService = services.find(s => String(s.nombre || '').trim().toLowerCase() === String(selectedServName).trim().toLowerCase());
        if (matchingService) {
            selectedCapacidad = parseInt(matchingService.capacidad || matchingService.cupo_maximo) || 1;
        }
    } else if (profName && profName !== 'columnas' && profName !== 'Cualquiera (Sin preferencia)' && profName !== 'Cualquiera') {
        selectedDuration = getServiceDuration(null, profName);
        const matchingService = services.find(s => String(s.profesional || '').trim().toLowerCase() === String(profName).trim().toLowerCase());
        if (matchingService) {
            selectedCapacidad = parseInt(matchingService.capacidad || matchingService.cupo_maximo) || 1;
        }
    } else if (services && services.length > 0) {
        selectedDuration = getServiceDuration(null, profName);
        selectedCapacidad = parseInt(services[0].capacidad || services[0].cupo_maximo) || 1;
    } else if (window.businessWebConfig?.intervalo_turnos === 'servicio' || !window.businessWebConfig?.intervalo_turnos) {
        selectedDuration = getServiceDuration(null, null);
    } else if (interval && typeof interval === 'number' && interval > 0) {
        selectedDuration = interval;
    } else if (interval && !isNaN(parseInt(interval)) && parseInt(interval) > 0) {
        selectedDuration = parseInt(interval);
    }

    const slots = computeDynamicTimeSlotsForDate(dateStr, profName, selectedDuration, selectedCapacidad, startStr, endStr);
    cal_availableTimes.length = 0;
    cal_availableTimes.push(...slots);
    return slots;
}
generateTimeSlots();

// Función inteligente para sincronizar los calendarios en tiempo real
window.refreshCalendarData = function() {
    // Auto-refresco del calendario en segundo plano cada 30 segundos
    if (!window.calendarPollingInterval) {
        window.calendarPollingInterval = setInterval(window.refreshCalendarData, 30000);
    }

    if (isAdmin) {
        if (document.getElementById('weeklyCalendarView')) {
            if (false) initWizard();
        } else if (typeof cal_selectedDate !== 'undefined' && cal_selectedDate) {
            if (isAdmin && !isPreviewMode && typeof renderAdminDayView === 'function') {
                renderAdminDayView(toYYYYMMDD(cal_selectedDate));
            } else if (typeof cal_renderTimeSlots === 'function') {
                cal_renderTimeSlots();
            }
        }
        if (document.getElementById('weeklyCalendarView')) {
            if (!isPreviewMode && document.getElementById('adminWeeklyGrid')) {
                cal_fetchBookedTimesWeeklyAdmin(); // Esta función ya hace Promise.all internamente
            } else {
                fetchAllAppointments();
                cal_fetchBookedTimesWeekly();
            }
        } else {
            fetchAllAppointments();
            cal_fetchBookedTimes();
        }
    } else {
        if (document.getElementById('weeklyCalendarView')) cal_fetchBookedTimesWeekly();
        else cal_fetchBookedTimes();
    }
};

function cal_fetchBookedTimes() {
    let prof = globalSelectedProfessional;
    if (window.currentUserIsProfOnlyOwn && window.currentProfOnlyOwnName) {
        prof = window.currentProfOnlyOwnName;
        globalSelectedProfessional = window.currentProfOnlyOwnName;
        adminWeeklySelectedProf = window.currentProfOnlyOwnName;
    } else if (!prof || prof === 'columnas') {
        const profSelect = document.getElementById('profesionalSelect');
        prof = profSelect ? profSelect.value : '';
    }

    let url = negocioSlug ? `backend/obtener_turnos_ocupados.php?n=${negocioSlug}` : `backend/obtener_turnos_ocupados.php`;
    if (prof && prof !== 'Cualquiera (Sin preferencia)' && prof !== 'Cualquiera' && prof !== 'columnas' && prof !== 'todos') {
        url += (url.includes('?') ? '&' : '?') + `p=${encodeURIComponent(prof)}`;
    }

    fetch(url)
    .then(res => res.json())
    .then(data => {
        cal_bookedSlots = data;
        if (data && data._config) {
            if (data._config.es_profesional_propio && data._config.profesional_fijado) {
                window.currentUserIsProfOnlyOwn = true;
                window.currentProfOnlyOwnName = data._config.profesional_fijado;
                globalSelectedProfessional = data._config.profesional_fijado;
                adminWeeklySelectedProf = data._config.profesional_fijado;

                const filterContainer = document.getElementById('calendarViewFilterContainer');
                if (filterContainer) filterContainer.style.setProperty('display', 'none', 'important');
            }
            window.businessWebConfig = Object.assign(window.businessWebConfig || {}, data._config);
        }
        if (isAdmin && !isPreviewMode && typeof cal_selectedDate !== 'undefined' && cal_selectedDate && !document.getElementById('weeklyCalendarView') && typeof renderAdminDayView === 'function') {
            renderAdminDayView(toYYYYMMDD(cal_selectedDate));
        } else if (cal_selectedDate) {
            cal_renderTimeSlots();
        }
        cal_renderCalendar();

        const gl = document.getElementById('globalLoader');
        if (gl) {
            gl.classList.add('opacity-0');
            setTimeout(() => gl.classList.add('hidden'), 150);
        }
    })
    .catch(err => {
        console.error('Error al cargar turnos ocupados:', err);
        const gl = document.getElementById('globalLoader');
        if (gl) {
            gl.classList.add('opacity-0');
            setTimeout(() => gl.classList.add('hidden'), 150);
        }
    });
}

window.cal_changeMonth = function(delta) {
    const effectiveIsAdmin = isAdmin && !isPreviewMode;
    if (!effectiveIsAdmin && delta < 0) {
        const today = new Date();
        if (cal_currentDate.getFullYear() < today.getFullYear() || 
           (cal_currentDate.getFullYear() === today.getFullYear() && cal_currentDate.getMonth() <= today.getMonth())) {
            return;
        }
    }
    // Para evitar la omisión/salto de meses en días 29, 30 o 31 (ej. 31 de agosto + 1 mes -> 1 de octubre):
    // Forzamos el día a 1 antes de modificar el mes.
    cal_currentDate.setDate(1);
    cal_currentDate.setMonth(cal_currentDate.getMonth() + delta);
    cal_renderCalendar();
};

function cal_getIosServiceColor(apt) {
    if (!apt) return '#0ea5e9';
    if (apt.estado === 'bloqueado') return '#ef4444';
    if (apt.estado === 'pendiente') return '#f59e0b';
    const svcName = String(apt.servicio || '').trim().toLowerCase();
    if (svcName && Array.isArray(services)) {
        const matched = services.find(s => String(s.nombre || '').trim().toLowerCase() === svcName);
        if (matched && matched.color && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(matched.color).trim())) {
            return String(matched.color).trim();
        }
    }
    const palette = ['#0d9488', '#6366f1', '#ec4899', '#0284c7', '#8b5cf6', '#10b981'];
    let hash = 0;
    const seed = svcName || String(apt.profesional || apt.id || '0');
    for (let k = 0; k < seed.length; k++) hash = ((hash << 5) - hash) + seed.charCodeAt(k);
    return palette[Math.abs(hash) % palette.length];
}

function cal_getFilteredAppointmentsByDateMap() {
    const map = {};
    if (!Array.isArray(allAppointments)) return map;
    allAppointments.forEach(t => {
        if (!t || !t.fecha) return;
        if (t.estado === 'eliminado' || t.estado === 'cancelado' || t.estado === 'rechazado') return;
        if (typeof window.isCalendarClassTurno === 'function' && window.isCalendarClassTurno(t)) return;
        if (window.currentUserIsProfOnlyOwn && window.currentProfOnlyOwnName) {
            if (!t.profesional || !window.isSameProf(t.profesional, window.currentProfOnlyOwnName)) return;
        } else if (globalSelectedProfessional && globalSelectedProfessional !== 'columnas' && globalSelectedProfessional !== 'todos' && globalSelectedProfessional !== 'Cualquiera' && globalSelectedProfessional !== 'Cualquiera (Sin preferencia)') {
            if (!t.profesional || !window.isSameProf(t.profesional, globalSelectedProfessional)) return;
        }
        if (!map[t.fecha]) map[t.fecha] = [];
        map[t.fecha].push(t);
    });
    Object.keys(map).forEach(k => {
        map[k].sort((a, b) => String(a.hora || '').localeCompare(String(b.hora || '')));
    });
    return map;
}

window.iosAdminDayMode = window.iosAdminDayMode || 'timeline';

window.toggleIosAdminDayMode = function() {
    window.iosAdminDayMode = (window.iosAdminDayMode === 'timeline') ? 'list' : 'timeline';
    if (cal_selectedDate && typeof renderAdminDayView === 'function') {
        renderAdminDayView(toYYYYMMDD(cal_selectedDate));
    }
};

window.goToMonthlyToday = function() {
    const now = new Date();
    const todayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    cal_currentDate = new Date(todayDate.getFullYear(), todayDate.getMonth(), 1);
    const effectiveIsAdmin = isAdmin && !isPreviewMode;
    if (effectiveIsAdmin || window.isWorkingDay(todayDate)) {
        cal_selectDate(todayDate);
    } else {
        cal_renderCalendar();
        if (typeof showToast === 'function') {
            showToast('Hoy el establecimiento está cerrado. Elegí otro día habilitado.', 'info');
        }
    }
};

window.setIosMobileFocus = function(mode) {
    const pillMonth = document.getElementById('iosPillMonthBtn');
    const pillDay = document.getElementById('iosPillDayBtn');
    const activeClasses = ['bg-white', 'dark:bg-slate-700', 'text-slate-900', 'dark:text-white', 'shadow-2xs'];
    const idleClasses = ['text-slate-500', 'dark:text-slate-400'];

    if (pillMonth && pillDay) {
        if (mode === 'day') {
            pillDay.classList.add(...activeClasses);
            pillDay.classList.remove(...idleClasses);
            pillMonth.classList.remove(...activeClasses);
            pillMonth.classList.add(...idleClasses);
        } else {
            pillMonth.classList.add(...activeClasses);
            pillMonth.classList.remove(...idleClasses);
            pillDay.classList.remove(...activeClasses);
            pillDay.classList.add(...idleClasses);
        }
    }

    if (mode === 'day') {
        if (!cal_selectedDate) {
            const now = new Date();
            const todayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            cal_selectDate(todayDate);
        }
        const dayContainer = document.getElementById('dayDetailsContainer');
        if (dayContainer) {
            dayContainer.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    } else {
        const monthBox = document.getElementById('calMonthlyBox');
        if (monthBox) {
            monthBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }
};

function renderIosWeekStrip(containerId, anchorDate, effectiveIsAdmin) {
    const container = document.getElementById(containerId);
    if (!container || !anchorDate) return;

    const confPrimerDia = window.businessWebConfig?.primer_dia_semana;
    const startDay = (confPrimerDia !== undefined && confPrimerDia !== null) ? parseInt(confPrimerDia) : 1;
    const anchor = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), anchorDate.getDate());
    const diffToStart = (anchor.getDay() - startDay + 7) % 7;
    const weekStart = new Date(anchor);
    weekStart.setDate(anchor.getDate() - diffToStart);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dayLetters = startDay === 1 ? ['L', 'M', 'M', 'J', 'V', 'S', 'D'] : ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
    const aptsByDate = effectiveIsAdmin ? cal_getFilteredAppointmentsByDateMap() : {};

    container.innerHTML = '';
    for (let i = 0; i < 7; i++) {
        const d = new Date(weekStart);
        d.setDate(weekStart.getDate() + i);
        const ds = toYYYYMMDD(d);
        const isSelected = d.getTime() === anchor.getTime();
        const isToday = d.getTime() === today.getTime();
        const isPast = d < today;
        const isClosed = !window.isWorkingDay(d);
        const isBlocked = cal_bookedSlots[ds] && cal_bookedSlots[ds].includes('blocked_day');
        const clickable = effectiveIsAdmin ? true : (!isPast && !isClosed && !isBlocked);
        const hasEvents = effectiveIsAdmin && aptsByDate[ds] && aptsByDate[ds].length > 0;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `ios-week-strip-btn ${clickable ? 'cursor-pointer' : 'opacity-40 cursor-not-allowed'}`;
        if (!clickable) btn.disabled = true;

        let numClass = 'w-8 h-8 rounded-full flex items-center justify-center text-xs sm:text-sm font-extrabold transition-all ';
        if (isSelected) {
            numClass += isToday
                ? 'bg-[var(--color-primario,#D11149)] text-white shadow-sm'
                : 'bg-[var(--color-secundario,#fc8712)] text-white shadow-sm';
        } else if (isToday) {
            numClass += 'text-[var(--color-primario,#D11149)] bg-[color-mix(in_srgb,var(--color-primario,#D11149)_10%,transparent)]';
        } else {
            numClass += 'text-slate-700 dark:text-slate-200';
        }

        const dotHtml = hasEvents
            ? `<span class="w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-[var(--color-primario,#D11149)]' : 'bg-slate-400'}"></span>`
            : '<span class="w-1.5 h-1.5 rounded-full opacity-0"></span>';

        btn.innerHTML = `
            <span class="text-[10px] font-bold uppercase ${isToday ? 'text-[var(--color-primario,#D11149)]' : 'text-slate-400'}">${dayLetters[i]}</span>
            <span class="${numClass}">${d.getDate()}</span>
            ${dotHtml}
        `;

        if (clickable) {
            btn.addEventListener('click', () => {
                if (d.getMonth() !== cal_currentDate.getMonth() || d.getFullYear() !== cal_currentDate.getFullYear()) {
                    cal_currentDate = new Date(d.getFullYear(), d.getMonth(), 1);
                }
                cal_selectDate(d);
            });
        }
        container.appendChild(btn);
    }
}

function renderIosAdminTimeline(dateString, appointmentsForDay, isPastDay, isTodaySelected) {
    const grid = document.getElementById('iosAdminTimelineGrid');
    const scrollBox = document.getElementById('iosAdminTimelineScroll');
    const countBadge = document.getElementById('iosAdminDayCountBadge');
    if (!grid) return;

    const HOUR_HEIGHT = 64;
    const fmtMins = (totalM) => {
        const hh = Math.floor(totalM / 60) % 24;
        const mm = totalM % 60;
        return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    };

    const parseHour = (str, fallback) => {
        if (!str || typeof str !== 'string') return fallback;
        const m = str.match(/^(\d{1,2})/);
        return m ? Math.max(0, Math.min(23, parseInt(m[1], 10))) : fallback;
    };

    // Obtener horario real de apertura, cierre y descansos configurados para ese día
    const daySched = (typeof window.getDayScheduleTramos === 'function')
        ? window.getDayScheduleTramos(dateString)
        : { isClosed: false, tramos: [], hasCustomTramos: false };

    let minHour = parseHour(window.businessWebConfig?.hora_apertura, 9);
    let maxHour = parseHour(window.businessWebConfig?.hora_cierre, 19);
    const breakRanges = [];

    if (daySched && !daySched.isClosed && Array.isArray(daySched.tramos) && daySched.tramos.length > 0) {
        const firstStart = daySched.tramos[0].start;
        const lastEnd = daySched.tramos[daySched.tramos.length - 1].end;
        minHour = Math.max(0, Math.floor(firstStart / 60));
        maxHour = Math.min(24, Math.ceil(lastEnd / 60));

        // Calcular tramos de DESCANSO entre bloques de atención del día
        for (let t = 0; t < daySched.tramos.length - 1; t++) {
            const bStart = daySched.tramos[t].end;
            const bEnd = daySched.tramos[t + 1].start;
            if (bEnd > bStart) {
                breakRanges.push({ start: bStart, end: bEnd });
            }
        }
    }
    if (maxHour <= minHour) maxHour = Math.min(24, minHour + 10);

    const parsedApts = (appointmentsForDay || []).map(apt => {
        const parts = String(apt.hora || '09:00').substring(0, 5).split(':').map(Number);
        const startMins = ((parts[0] || 0) * 60) + (parts[1] || 0);
        const dur = Math.max(15, parseInt(apt.duracion_minutos || apt.duracion || 30, 10) || 30);
        const endMins = startMins + dur;
        return { apt, startMins, endMins, dur };
    }).sort((a, b) => a.startMins - b.startMins || b.dur - a.dur);

    parsedApts.forEach(item => {
        const sH = Math.floor(item.startMins / 60);
        const eH = Math.ceil(item.endMins / 60);
        if (sH < minHour) minHour = Math.max(0, sH);
        if (eH > maxHour) maxHour = Math.min(24, eH);
    });

    const totalHours = Math.max(1, maxHour - minHour);
    const totalHeight = totalHours * HOUR_HEIGHT;
    grid.innerHTML = '';
    grid.style.height = `${totalHeight + 16}px`;

    if (countBadge) {
        const n = parsedApts.length;
        countBadge.textContent = n === 0 ? 'Sin turnos' : `${n} ${n === 1 ? 'turno' : 'turnos'}`;
    }

    // 1. Filas horarias dentro del rango real del local (incluyendo marca final de cierre)
    for (let h = minHour; h < maxHour; h++) {
        const topPx = (h - minHour) * HOUR_HEIGHT;
        const hourLabel = `${String(h).padStart(2, '0')}:00`;

        const row = document.createElement('div');
        row.className = 'absolute inset-x-0 flex items-start group cursor-pointer';
        row.style.top = `${topPx}px`;
        row.style.height = `${HOUR_HEIGHT}px`;

        row.innerHTML = `
            <div class="w-12 shrink-0 pr-2.5 -mt-2 text-right text-[11px] font-semibold text-slate-400 dark:text-slate-500 tabular-nums select-none leading-none">${hourLabel}</div>
            <div class="flex-1 h-full border-t border-slate-100 dark:border-slate-800/90 group-hover:bg-slate-50/70 dark:group-hover:bg-slate-800/35 transition-colors relative">
                <div class="absolute inset-x-0 top-1/2 border-t border-dashed border-slate-100/70 dark:border-slate-800/40 pointer-events-none"></div>
            </div>
        `;

        row.addEventListener('click', (e) => {
            if (e.target.closest('.ios-timeline-event') || e.target.closest('.ios-break-block')) return;
            const rect = row.getBoundingClientRect();
            const relY = e.clientY - rect.top;
            const clickedMins = (relY >= HOUR_HEIGHT / 2) ? '30' : '00';
            const clickedTime = `${String(h).padStart(2, '0')}:${clickedMins}`;
            if (typeof openManualTurnoModal === 'function') {
                openManualTurnoModal(clickedTime);
            }
        });

        row.addEventListener('dragover', (e) => {
            e.preventDefault();
            row.classList.add('bg-primary/5');
        });
        row.addEventListener('dragleave', () => {
            row.classList.remove('bg-primary/5');
        });
        row.addEventListener('drop', (e) => {
            e.preventDefault();
            row.classList.remove('bg-primary/5');
            const aptId = e.dataTransfer.getData('text/plain');
            if (aptId && typeof moveAppointmentToDate === 'function') {
                moveAppointmentToDate(aptId, dateString, hourLabel);
            }
        });

        grid.appendChild(row);
    }

    // Marca final con hora de cierre
    const endRow = document.createElement('div');
    endRow.className = 'absolute inset-x-0 flex items-start pointer-events-none';
    endRow.style.top = `${totalHeight}px`;
    endRow.innerHTML = `
        <div class="w-12 shrink-0 pr-2.5 -mt-2 text-right text-[11px] font-semibold text-slate-400 dark:text-slate-500 tabular-nums select-none leading-none">${String(maxHour % 24).padStart(2, '0')}:00</div>
        <div class="flex-1 border-t border-slate-100 dark:border-slate-800/90"></div>
    `;
    grid.appendChild(endRow);

    // 1.5. Franjas visuales de DESCANSO configuradas por el negocio (solo visibles para Admin)
    if (breakRanges.length > 0) {
        breakRanges.forEach(br => {
            const topPx = ((br.start - minHour * 60) / 60) * HOUR_HEIGHT;
            const heightPx = Math.max(28, ((br.end - br.start) / 60) * HOUR_HEIGHT);
            const breakDiv = document.createElement('div');
            breakDiv.className = 'ios-break-block absolute right-0 rounded-xl border border-dashed border-slate-300/90 dark:border-slate-600/80 flex items-center justify-center gap-2 px-3 z-[5] select-none';
            breakDiv.style.left = '52px';
            breakDiv.style.top = `${topPx + 1}px`;
            breakDiv.style.height = `${heightPx - 2}px`;
            breakDiv.innerHTML = `
                <span class="material-symbols-outlined text-[16px] text-slate-400 dark:text-slate-400">free_breakfast</span>
                <span class="text-[11px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-300">DESCANSO</span>
                <span class="text-[10px] font-bold text-slate-400 dark:text-slate-400 tabular-nums">${fmtMins(br.start)} – ${fmtMins(br.end)}</span>
            `;
            grid.appendChild(breakDiv);
        });
    }

    // 2. Capa de eventos proporcionales (con manejo automático de solapamientos)
    const eventsLayer = document.createElement('div');
    eventsLayer.className = 'absolute top-0 bottom-0 right-0 pointer-events-none z-10';
    eventsLayer.style.left = '52px';

    // Asignación de columnas para turnos superpuestos
    const clusters = [];
    parsedApts.forEach(item => {
        let placed = false;
        for (const cluster of clusters) {
            if (cluster.maxEnd > item.startMins) {
                cluster.items.push(item);
                cluster.maxEnd = Math.max(cluster.maxEnd, item.endMins);
                placed = true;
                break;
            }
        }
        if (!placed) {
            clusters.push({ items: [item], maxEnd: item.endMins });
        }
    });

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
            const { apt, startMins, endMins } = item;
            const topPx = ((startMins - minHour * 60) / 60) * HOUR_HEIGHT;
            const heightPx = Math.max(34, ((endMins - startMins) / 60) * HOUR_HEIGHT - 2);
            const widthPct = 100 / totalCols;
            const leftPct = item._col * widthPct;

            const accent = cal_getIosServiceColor(apt);
            const isPend = apt.estado === 'pendiente';
            const isBlocked = apt.estado === 'bloqueado';
            const clientName = apt.cliente_nombre || ((apt.nombre || '') + ' ' + (apt.apellido || '')).trim() || 'Sin Nombre';
            const titleText = isBlocked ? 'Horario Bloqueado' : (apt.servicio || clientName);
            const subtitleText = isBlocked ? (apt.notas || 'Bloqueo manual') : clientName;
            const timeRange = `${fmtMins(startMins)} – ${fmtMins(endMins)}`;
            const safeTitle = typeof escapeHtml === 'function' ? escapeHtml(titleText) : titleText;
            const safeSub = typeof escapeHtml === 'function' ? escapeHtml(subtitleText) : subtitleText;
            const safeProf = apt.profesional ? (typeof escapeHtml === 'function' ? escapeHtml(apt.profesional) : apt.profesional) : '';

            const card = document.createElement('div');
            card.className = 'ios-timeline-event pointer-events-auto absolute rounded-xl px-2.5 py-1.5 overflow-hidden cursor-pointer transition-all hover:shadow-md hover:brightness-[0.98] select-none';
            card.style.top = `${topPx + 1}px`;
            card.style.height = `${heightPx}px`;
            card.style.left = `calc(${leftPct}% + 2px)`;
            card.style.width = `calc(${widthPct}% - 4px)`;
            card.style.backgroundColor = `color-mix(in srgb, ${accent} 13%, #ffffff)`;
            card.style.border = `1px solid color-mix(in srgb, ${accent} 28%, transparent)`;
            card.style.borderLeft = `4px solid ${accent}`;

            if (!isBlocked) {
                card.draggable = true;
                card.title = `${titleText} (${timeRange}) — Click para gestionar o arrastrá a otro día/hora`;
                card.addEventListener('dragstart', (e) => {
                    e.dataTransfer.setData('text/plain', apt.id);
                    setTimeout(() => card.classList.add('opacity-50'), 0);
                });
                card.addEventListener('dragend', () => {
                    card.classList.remove('opacity-50');
                });
            }

            const compact = heightPx < 48;
            card.innerHTML = `
                <div class="flex items-start justify-between gap-1 leading-tight">
                    <div class="min-w-0 flex-1">
                        <div class="text-xs font-extrabold text-slate-900 truncate">${safeTitle}</div>
                        ${!compact ? `<div class="text-[11px] font-semibold text-slate-600 truncate mt-0.5">${safeSub}${safeProf && safeProf !== 'Cualquiera' ? ` · ${safeProf}` : ''}</div>` : ''}
                    </div>
                    ${isPend ? `<span class="shrink-0 text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800">Pend.</span>` : ''}
                </div>
                <div class="flex items-center gap-1 text-[10px] font-bold mt-0.5" style="color: ${accent};">
                    <span class="material-symbols-outlined text-[12px]">schedule</span>
                    <span>${timeRange}</span>
                    ${compact && !isBlocked ? `<span class="text-slate-500 truncate">· ${safeSub}</span>` : ''}
                </div>
            `;

            card.addEventListener('click', (e) => {
                e.stopPropagation();
                if (isBlocked) {
                    if (typeof cancelarTurnoAdmin === 'function') cancelarTurnoAdmin(apt.id);
                } else if (typeof window.openEditTurnoModal === 'function') {
                    window.openEditTurnoModal(apt.id);
                }
            });

            eventsLayer.appendChild(card);
        });
    });

    grid.appendChild(eventsLayer);

    // 3. Línea roja/primaria de hora actual si estamos viendo Hoy
    if (isTodaySelected) {
        const now = new Date();
        const nowMins = now.getHours() * 60 + now.getMinutes();
        if (nowMins >= minHour * 60 && nowMins <= maxHour * 60) {
            const topNow = ((nowMins - minHour * 60) / 60) * HOUR_HEIGHT;
            const nowLine = document.createElement('div');
            nowLine.className = 'absolute inset-x-0 pointer-events-none flex items-center z-20';
            nowLine.style.top = `${topNow}px`;
            nowLine.innerHTML = `
                <span class="w-12 pr-1.5 text-right text-[10px] font-black text-[var(--color-primario,#D11149)] tabular-nums">${fmtMins(nowMins)}</span>
                <span class="w-2.5 h-2.5 rounded-full bg-[var(--color-primario,#D11149)] -ml-1 shrink-0 shadow-xs"></span>
                <div class="flex-1 h-[2px] bg-[var(--color-primario,#D11149)]"></div>
            `;
            grid.appendChild(nowLine);
        }
    }

    // Auto-scroll suave al primer turno del día o a la hora actual
    if (scrollBox) {
        let targetMins = null;
        if (parsedApts.length > 0) {
            targetMins = Math.max(minHour * 60, parsedApts[0].startMins - 45);
        } else if (isTodaySelected) {
            const now = new Date();
            targetMins = Math.max(minHour * 60, (now.getHours() * 60 + now.getMinutes()) - 60);
        }
        if (targetMins !== null) {
            const targetPx = ((targetMins - minHour * 60) / 60) * HOUR_HEIGHT;
            scrollBox.scrollTop = Math.max(0, targetPx);
        }
    }
}

function cal_renderCalendar() {
    const monthYearEl = document.getElementById('monthYear');
    if (!monthYearEl) return;

    const year = cal_currentDate.getFullYear();
    const month = cal_currentDate.getMonth();
    const isIosTheme = Boolean(document.getElementById('calMonthlyBox')?.classList.contains('ios-cal-theme'));
    const iosYearBadge = document.getElementById('iosYearBadge');
    const monthOnlyName = new Intl.DateTimeFormat('es-ES', { month: 'long' }).format(cal_currentDate);

    if (isIosTheme && iosYearBadge) {
        iosYearBadge.textContent = String(year);
        monthYearEl.textContent = monthOnlyName;
    } else {
        monthYearEl.textContent = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' }).format(cal_currentDate);
    }

    const iosAdminBackMonthLabel = document.getElementById('iosAdminBackMonthLabel');
    if (iosAdminBackMonthLabel) iosAdminBackMonthLabel.textContent = monthOnlyName;
    const iosClientBackMonthLabel = document.getElementById('iosClientBackMonthLabel');
    if (iosClientBackMonthLabel) iosClientBackMonthLabel.textContent = monthOnlyName;
    
    const effectiveIsAdmin = isAdmin && !isPreviewMode;
    const iosQuickAddBtn = document.getElementById('iosQuickAddBtn');
    if (iosQuickAddBtn) {
        if (effectiveIsAdmin) {
            iosQuickAddBtn.classList.remove('hidden');
            iosQuickAddBtn.classList.add('inline-flex');
        } else {
            iosQuickAddBtn.classList.add('hidden');
            iosQuickAddBtn.classList.remove('inline-flex');
        }
    }

    const prevMonthBtn = document.getElementById('prevMonth');
    if (prevMonthBtn) {
        if (!effectiveIsAdmin) {
            const today = new Date();
            const isCurrentOrPastMonth = (cal_currentDate.getFullYear() < today.getFullYear()) ||
                (cal_currentDate.getFullYear() === today.getFullYear() && cal_currentDate.getMonth() <= today.getMonth());
            if (isCurrentOrPastMonth) {
                prevMonthBtn.classList.add('opacity-30', 'cursor-not-allowed', 'pointer-events-none');
                prevMonthBtn.disabled = true;
            } else {
                prevMonthBtn.classList.remove('opacity-30', 'cursor-not-allowed', 'pointer-events-none');
                prevMonthBtn.disabled = false;
            }
        } else {
            prevMonthBtn.classList.remove('opacity-30', 'cursor-not-allowed', 'pointer-events-none');
            prevMonthBtn.disabled = false;
        }
    }

    // Obtener configuración del primer día de la semana (1 = Lunes por defecto, 0 = Domingo)
    const confPrimerDia = window.businessWebConfig?.primer_dia_semana;
    const startDay = (confPrimerDia !== undefined && confPrimerDia !== null) ? parseInt(confPrimerDia) : 1;

    // Actualizar dinámicamente las columnas del encabezado de la semana
    const weekdaysHeader = document.getElementById('calendarWeekdaysHeader');
    if (weekdaysHeader) {
        if (isIosTheme) {
            weekdaysHeader.innerHTML = startDay === 1
                ? '<div>L</div><div>M</div><div>M</div><div>J</div><div>V</div><div>S</div><div>D</div>'
                : '<div>D</div><div>L</div><div>M</div><div>M</div><div>J</div><div>V</div><div>S</div>';
        } else if (startDay === 1) {
            weekdaysHeader.innerHTML = '<div>Lun</div><div>Mar</div><div>Mie</div><div>Jue</div><div>Vie</div><div>Sab</div><div>Dom</div>';
        } else {
            weekdaysHeader.innerHTML = '<div>Dom</div><div>Lun</div><div>Mar</div><div>Mie</div><div>Jue</div><div>Vie</div><div>Sab</div>';
        }
    }

    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const today = new Date();
    today.setHours(0,0,0,0);
    
    const calendarDays = document.getElementById('calendarDays');
    calendarDays.innerHTML = '';

    // Mapa de turnos filtrados por día para renderizar pills estilo iOS en modo Admin
    const aptsByDate = (isIosTheme && effectiveIsAdmin) ? cal_getFilteredAppointmentsByDateMap() : {};
    const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
    let totalMonthTurnos = 0;
    if (isIosTheme && effectiveIsAdmin) {
        Object.keys(aptsByDate).forEach(k => {
            if (k.startsWith(monthPrefix)) totalMonthTurnos += aptsByDate[k].length;
        });
    }
    const summaryPill = document.getElementById('iosMonthSummaryPill');
    if (summaryPill) {
        if (isIosTheme && effectiveIsAdmin) {
            summaryPill.textContent = `${totalMonthTurnos} ${totalMonthTurnos === 1 ? 'turno' : 'turnos'}`;
            summaryPill.classList.remove('hidden');
        } else {
            summaryPill.classList.add('hidden');
        }
    }

    // Detectar si el cliente eligió un servicio con horarios propios para resaltar visualmente sus días disponibles
    const activeSvcForHighlight = (!effectiveIsAdmin && typeof window.getActiveCalendarServiceObj === 'function')
        ? window.getActiveCalendarServiceObj()
        : null;
    let hasSvcCustomSchedule = false;
    if (activeSvcForHighlight && activeSvcForHighlight.horarios_especificos_json) {
        try {
            const parsedSpec = typeof activeSvcForHighlight.horarios_especificos_json === 'string'
                ? JSON.parse(activeSvcForHighlight.horarios_especificos_json)
                : activeSvcForHighlight.horarios_especificos_json;
            hasSvcCustomSchedule = Boolean(parsedSpec && typeof parsedSpec === 'object' && Object.keys(parsedSpec).length > 0);
        } catch (e) {}
    }

    // Mostrar/ocultar leyenda intuitiva debajo de la grilla cuando hay un servicio con horarios propios seleccionado
    let svcLegendEl = document.getElementById('serviceScheduleLegend');
    if (hasSvcCustomSchedule && activeSvcForHighlight && calendarDays.parentElement) {
        if (!svcLegendEl) {
            svcLegendEl = document.createElement('div');
            svcLegendEl.id = 'serviceScheduleLegend';
            calendarDays.insertAdjacentElement('afterend', svcLegendEl);
        }
        const safeSvcName = typeof escapeHtml === 'function' ? escapeHtml(activeSvcForHighlight.nombre || '') : (activeSvcForHighlight.nombre || '');
        svcLegendEl.className = 'mt-3 px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-200 text-center flex-wrap w-full max-w-full';
        svcLegendEl.innerHTML = `
            <span class="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0 animate-pulse"></span>
            <span class="break-words leading-snug">Días resaltados en verde: disponibles para <strong class="font-extrabold">${safeSvcName}</strong></span>
        `;
    } else if (svcLegendEl) {
        svcLegendEl.remove();
    }
    
    // Desplazamiento inicial según el primer día de la semana (Lunes vs Domingo)
    const offset = (firstDay - startDay + 7) % 7;
    for (let i = 0; i < offset; i++) calendarDays.innerHTML += `<div class="${isIosTheme ? 'border-t border-slate-100 dark:border-slate-800/80' : ''}"></div>`;
    
    const maxPillsPerDay = window.innerWidth < 640 ? 2 : 3;

    for (let i = 1; i <= daysInMonth; i++) {
        const date = new Date(year, month, i);
        const isPast = date < today;
        const dateString = toYYYYMMDD(date);
        const isGeneralBlock = cal_bookedSlots[dateString] && cal_bookedSlots[dateString].includes('blocked_day');
        let isProfBlock = cal_bookedSlots[dateString] && cal_bookedSlots[dateString].includes('blocked_day_prof');
        if (!globalSelectedProfessional || globalSelectedProfessional === 'columnas' || globalSelectedProfessional === 'Cualquiera (Sin preferencia)' || globalSelectedProfessional === 'Cualquiera') {
            isProfBlock = false;
        }
        const isDayBlocked = isGeneralBlock || isProfBlock;
        const isNotWorkingDay = !window.isWorkingDay(date);
        
        const isClosedDay = isNotWorkingDay;
        const visuallyDisabled = isPast || isDayBlocked || isClosedDay;
        const isClickable = effectiveIsAdmin ? true : (!isClosedDay && !isPast && !isDayBlocked);

        const isToday = date.getTime() === today.getTime();
        const dayDiv = document.createElement('div');

        if (isIosTheme) {
            dayDiv.className = `ios-cal-day calendar-day min-w-0 overflow-hidden flex flex-col items-center ${effectiveIsAdmin ? 'justify-start min-h-[82px] sm:min-h-[96px]' : 'justify-center min-h-[48px] sm:min-h-[56px]'} pt-1.5 pb-1.5 px-1 transition-colors relative ${isClickable ? 'cursor-pointer' : 'pointer-events-none cursor-not-allowed select-none'}`;
            if (isToday) dayDiv.classList.add('is-today');

            let numOpacityClass = 'text-slate-800 dark:text-slate-100';
            if (visuallyDisabled) {
                dayDiv.classList.add('disabled');
                numOpacityClass = 'text-slate-300 dark:text-slate-600';
                if (isClosedDay) {
                    dayDiv.title = hasSvcCustomSchedule
                        ? `${activeSvcForHighlight.nombre} no atiende este día`
                        : (isToday ? 'Hoy está cerrado — Hacé click en otro día habilitado' : 'Establecimiento cerrado');
                } else if (isPast) {
                    dayDiv.title = effectiveIsAdmin ? 'Día pasado (Click para ver agenda)' : 'Día anterior no disponible';
                } else {
                    dayDiv.title = effectiveIsAdmin ? 'Día bloqueado (Click para gestionar)' : 'Sin cupos disponibles';
                }
            } else if (hasSvcCustomSchedule) {
                dayDiv.classList.add('ios-svc-available');
                numOpacityClass = 'text-emerald-800 dark:text-emerald-200';
                dayDiv.title = `Disponible para ${activeSvcForHighlight.nombre}`;
            }

            let pillsHtml = '';
            if (effectiveIsAdmin) {
                const dayApts = aptsByDate[dateString] || [];
                if (isDayBlocked && !isClosedDay) {
                    pillsHtml += `<span class="ios-event-pill mt-1 bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300">Bloqueado</span>`;
                } else if (dayApts.length > 0) {
                    const shown = dayApts.slice(0, maxPillsPerDay);
                    pillsHtml += '<div class="w-full min-w-0 overflow-hidden flex flex-col gap-[3px] mt-1.5">';
                    shown.forEach(apt => {
                        const color = cal_getIosServiceColor(apt);
                        const labelRaw = apt.estado === 'bloqueado'
                            ? 'Bloqueado'
                            : (apt.servicio || apt.cliente_nombre || apt.nombre || 'Turno');
                        const safeLabel = typeof escapeHtml === 'function' ? escapeHtml(labelRaw) : labelRaw;
                        pillsHtml += `<span class="ios-event-pill" style="background-color: color-mix(in srgb, ${color} 18%, #ffffff); color: ${color};" title="${String(apt.hora || '').substring(0,5)} ${safeLabel}">${safeLabel}</span>`;
                    });
                    if (dayApts.length > maxPillsPerDay) {
                        pillsHtml += `<span class="text-[9px] font-extrabold text-slate-400 dark:text-slate-500 text-center leading-none mt-0.5">+ ${dayApts.length - maxPillsPerDay}</span>`;
                    }
                    pillsHtml += '</div>';
                }
            } else if (hasSvcCustomSchedule && !visuallyDisabled) {
                pillsHtml = '<span class="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-0.5"></span>';
            } else if (isToday && isClosedDay) {
                pillsHtml = `<span class="text-[8px] font-black uppercase text-rose-500 leading-none mt-0.5">${hasSvcCustomSchedule ? 'Sin disp.' : 'Cerrado'}</span>`;
            }

            dayDiv.innerHTML = `<span class="ios-day-num cal-day-number ${numOpacityClass}">${i}</span>${pillsHtml}`;

            if (isMultiSelectMode && selectedDates.includes(dateString)) {
                dayDiv.classList.add('ios-multi-selected');
            } else if (cal_selectedDate && date.getTime() === cal_selectedDate.getTime() && !isMultiSelectMode) {
                dayDiv.classList.add('selected');
            }

            if (isToday || dayDiv.classList.contains('selected')) {
                const numEl = dayDiv.querySelector('.ios-day-num');
                if (numEl) {
                    numEl.style.setProperty('color', '#ffffff', 'important');
                    numEl.style.setProperty('text-shadow', 'none', 'important');
                }
            }
        } else {
            const todayBadge = isToday ? '<span class="glow-badge-today text-[8px] px-1.5 py-0.2 mb-0.5 scale-90">HOY</span>' : '';
            dayDiv.className = `p-1.5 sm:p-2 aspect-square flex flex-col items-center justify-center rounded-2xl transition-all duration-300 relative text-sm sm:text-base font-extrabold calendar-day`;
            if (isToday) dayDiv.classList.add('is-today');

            if (visuallyDisabled) {
                dayDiv.classList.add('disabled');
                if (isClosedDay) {
                    if (isToday) {
                        const closedLabel = hasSvcCustomSchedule ? 'Sin disp.' : 'Cerrado';
                        dayDiv.innerHTML = `${todayBadge}<span class="cal-day-number opacity-65 leading-none">${i}</span><span class="text-[8px] font-black uppercase text-rose-500 leading-none mt-0.5">${closedLabel}</span>`;
                    } else {
                        dayDiv.innerHTML = `<span class="cal-day-number opacity-45">${i}</span>`;
                    }
                    dayDiv.classList.add('pointer-events-none', 'cursor-not-allowed', 'select-none');
                } else if (isPast) {
                    dayDiv.innerHTML = `${todayBadge}<span class="cal-day-number opacity-55">${i}</span>`;
                    if (!effectiveIsAdmin) dayDiv.classList.add('pointer-events-none', 'cursor-not-allowed', 'select-none');
                } else {
                    dayDiv.innerHTML = `${todayBadge}<span class="cal-day-number opacity-65">${i}</span>`;
                    if (!effectiveIsAdmin && isDayBlocked) dayDiv.classList.add('pointer-events-none', 'cursor-not-allowed', 'select-none');
                }
                if (effectiveIsAdmin && isDayBlocked && !(isPast || isClosedDay)) {
                    dayDiv.style.border = '2px solid #ef4444';
                    dayDiv.style.color = '#ef4444';
                    dayDiv.style.cursor = 'pointer';
                }
            } else if (hasSvcCustomSchedule) {
                dayDiv.classList.add('bg-emerald-50', 'dark:bg-emerald-950/50', 'border-2', 'border-emerald-400', 'dark:border-emerald-500/70', 'text-emerald-800', 'dark:text-emerald-200', 'shadow-xs', 'hover:bg-emerald-100', 'hover:border-emerald-500', 'hover:-translate-y-0.5', 'cursor-pointer');
                dayDiv.innerHTML = `${todayBadge}<span class="cal-day-number leading-none">${i}</span><span class="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-0.5"></span>`;
            } else {
                dayDiv.innerHTML = `${todayBadge}<span class="cal-day-number">${i}</span>`;
            }

            if (isMultiSelectMode && selectedDates.includes(dateString)) {
                dayDiv.style.border = '2px solid var(--primary-color, #D11149)';
                dayDiv.style.backgroundColor = 'rgba(209, 17, 73, 0.15)';
            } else if (cal_selectedDate && date.getTime() === cal_selectedDate.getTime() && !isMultiSelectMode) {
                dayDiv.classList.add('selected');
                dayDiv.style.background = 'var(--color-primario, #D11149)';
                dayDiv.style.border = '3px solid var(--color-secundario, #fc8712)';
                dayDiv.style.color = '#ffffff';
                dayDiv.style.fontWeight = '900';
                dayDiv.style.borderRadius = '1rem';
                dayDiv.style.transform = 'scale(1.07)';
                dayDiv.style.zIndex = '10';
            }
        }

        if (isClickable) {
            dayDiv.addEventListener('click', () => handleDayClick(date));
            if (effectiveIsAdmin && !isDayBlocked && !isPast && !isNotWorkingDay) {
                dayDiv.addEventListener('dragover', (e) => {
                    e.preventDefault();
                    dayDiv.style.boxShadow = 'inset 0 0 0 2px var(--color-primario, #D11149)';
                });
                dayDiv.addEventListener('dragleave', () => {
                    dayDiv.style.boxShadow = '';
                });
                dayDiv.addEventListener('drop', (e) => {
                    e.preventDefault();
                    dayDiv.style.boxShadow = '';
                    const aptId = e.dataTransfer.getData('text/plain');
                    if (aptId && typeof moveAppointmentToDate === 'function') moveAppointmentToDate(aptId, dateString);
                });
            }
        }
        calendarDays.appendChild(dayDiv);
    }

    // Actualizar mensaje de estado vacío si hoy está cerrado y aún no se eligió fecha
    const emptyState = document.getElementById('emptyState');
    if (emptyState && !cal_selectedDate && !window.isWorkingDay(today)) {
        const msgEl = emptyState.querySelector('p');
        if (msgEl) {
            msgEl.innerHTML = `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-100 dark:bg-rose-900/50 text-[#D11149] dark:text-rose-300 text-[10px] font-black uppercase mb-1.5">Hoy Cerrado</span><br><strong class="text-slate-700 dark:text-slate-200">Hoy el establecimiento se encuentra cerrado.</strong><br><span class="text-xs text-slate-500 dark:text-slate-400">Hacé click en otro día habilitado del calendario para ver los horarios disponibles.</span>`;
        }
    }
}

window.scrollIfNotVisibleMobile = function(el, block = 'start') {
    if (!el || window.innerWidth >= 1024 || el.classList.contains('hidden')) return;
    setTimeout(() => {
        const rect = el.getBoundingClientRect();
        const vh = window.innerHeight || document.documentElement.clientHeight;
        const isComfortableInView = rect.top >= 64 && rect.top <= vh * 0.55 && rect.bottom <= vh + 120;
        if (!isComfortableInView) {
            el.scrollIntoView({ behavior: 'smooth', block });
        }
    }, 80);
};

function cal_renderTimeSlots(preserveSelected = true) {
    const timeSlotsContainer = document.getElementById('timeSlots');
    if (!timeSlotsContainer) return;

    const prevSelectedTime = preserveSelected ? cal_selectedTime : null;
    let preservedMatchFound = false;

    timeSlotsContainer.innerHTML = '';
    cal_selectedTime = null;
    document.getElementById('horaSeleccionada').value = '';
    
    const fechaActual = toYYYYMMDD(cal_selectedDate);
    const baseOcupadas = cal_bookedSlots[fechaActual] || [];
    const horasOcupadas = [...baseOcupadas, ...window.getBreakTimes(fechaActual)];
    const now = new Date();
    const selectedAtMidnight = new Date(cal_selectedDate.getFullYear(), cal_selectedDate.getMonth(), cal_selectedDate.getDate());
    const todayAtMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const isTodaySelected = selectedAtMidnight.getTime() === todayAtMidnight.getTime();
    const minAdvance = parseInt(window.businessWebConfig?.anticipacion_turno_min || 0, 10) || 0;

    if (!window.isWorkingDay(cal_selectedDate)) {
        const daySchedInfo = window.getDayScheduleTramos(cal_selectedDate);
        const isSvcClosed = Boolean(daySchedInfo && daySchedInfo.isServiceSpecificSchedule);
        const activeSvcObj = typeof window.getActiveCalendarServiceObj === 'function' ? window.getActiveCalendarServiceObj() : null;
        const safeSvcName = activeSvcObj && activeSvcObj.nombre
            ? (typeof escapeHtml === 'function' ? escapeHtml(activeSvcObj.nombre) : activeSvcObj.nombre)
            : 'Este servicio';
        const titleMsg = isSvcClosed
            ? `<strong>${safeSvcName}</strong> no tiene horarios disponibles este día.`
            : (isTodaySelected ? 'Hoy el establecimiento se encuentra cerrado.' : 'El establecimiento se encuentra cerrado este día.');
        const subMsg = isSvcClosed
            ? 'Elegí uno de los días resaltados en verde en el calendario.'
            : 'Por favor, hacé click en otro día habilitado del calendario para ver los horarios disponibles.';
        const badgeText = isSvcClosed ? 'Sin horarios' : (isTodaySelected ? 'Hoy Cerrado' : 'Cerrado');
        timeSlotsContainer.innerHTML = `
            <div class="col-span-full w-full max-w-full min-w-0 overflow-hidden p-3.5 sm:p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-center space-y-1.5 break-words">
                <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-100 dark:bg-rose-900/60 text-[#D11149] dark:text-rose-300 text-[10px] font-black uppercase">
                    <span class="material-symbols-outlined text-[14px]">event_busy</span> ${badgeText}
                </div>
                <p class="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 leading-snug break-words">${titleMsg}</p>
                <p class="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 leading-snug break-words">${subMsg}</p>
            </div>
        `;
        return;
    }

    let selectedDuration = 30;
    let selectedCapacidad = 1;
    const serviceSelect = document.getElementById('serviceSelect');
    if (serviceSelect && serviceSelect.value) {
        const sName = serviceSelect.value;
        let matchingService = null;
        if (typeof globalSelectedProfessional !== 'undefined' && globalSelectedProfessional) {
            matchingService = services.find(s => s.nombre === sName && s.profesional === globalSelectedProfessional);
        }
        if (!matchingService) matchingService = services.find(s => s.nombre === sName);
        if (matchingService) {
            selectedDuration = parseInt(matchingService.duracion || matchingService.duracion_minutos) || 30;
            selectedCapacidad = parseInt(matchingService.capacidad || matchingService.cupo_maximo) || 1;
        }
    } else if (services && services.length > 0) {
        selectedDuration = getServiceDuration(null, globalSelectedProfessional);
        selectedCapacidad = parseInt(services[0].capacidad || services[0].cupo_maximo) || 1;
    }
    
    let interval = 30;
    if (window.businessWebConfig && window.businessWebConfig.intervalo_turnos) {
        if (window.businessWebConfig.intervalo_turnos === 'servicio') {
            interval = selectedDuration;
        } else {
            interval = parseInt(window.businessWebConfig.intervalo_turnos) || 30;
        }
    }
    
    generateTimeSlots(null, null, interval, fechaActual, globalSelectedProfessional);

    const effectiveIsAdmin = isAdmin && !isPreviewMode;
    const isPastDay = selectedAtMidnight.getTime() < todayAtMidnight.getTime();

    cal_availableTimes.forEach((time) => {
        if (window.isTimeInBreak(time, fechaActual)) return; 
        const slot = document.createElement('div');
        const [hh, mm] = time.split(':').map(Number);
        const slotDate = new Date(cal_selectedDate.getFullYear(), cal_selectedDate.getMonth(), cal_selectedDate.getDate(), hh, mm, 0, 0);
        
        const countTaken = baseOcupadas.filter(t => t.substring(0, 5) === time).length;
        const slotStatus = getSlotStatus(fechaActual, time, selectedDuration, selectedCapacidad, baseOcupadas, isTodaySelected, slotDate, isPastDay);
        const isAvailable = slotStatus.available;

        if (isAvailable) {
            const isThisSelected = (prevSelectedTime && time === prevSelectedTime);
            if (isThisSelected) {
                cal_selectedTime = time;
                document.getElementById('horaSeleccionada').value = time;
                preservedMatchFound = true;
            }

            let spotsText = '';

            const clockIcon = '<span class="material-symbols-outlined text-[13px] opacity-70 inline-flex shrink-0">schedule</span>';
            slot.innerHTML = `<div class="flex items-center justify-center gap-1 w-full min-w-0">${clockIcon}<span class="whitespace-nowrap font-extrabold text-xs sm:text-[13px] tracking-tight leading-tight">${time}&nbsp;hs</span></div>${spotsText}`;
            slot.className = `time-slot flex flex-col justify-center items-center bg-white dark:bg-slate-900 py-2 px-1.5 rounded-2xl text-xs sm:text-[13px] font-extrabold border-1.5 ${isThisSelected ? 'selected border-primary' : 'border-slate-200 dark:border-slate-700'} text-slate-800 dark:text-slate-100 hover:border-[#FC8712] hover:text-[#D11149] hover:bg-rose-50/60 dark:hover:bg-rose-950/30 hover:-translate-y-0.5 hover:shadow-md cursor-pointer transition-all shadow-xs min-h-[38px] w-full`;
            if (isThisSelected) {
                slot.classList.add('selected');
            }
            
            slot.addEventListener('click', () => {
                document.querySelectorAll('.time-slot').forEach(el => el.classList.remove('selected'));
                slot.classList.add('selected');
                cal_selectedTime = time;
                document.getElementById('horaSeleccionada').value = time;
                const bookingDetails = document.getElementById('bookingDetailsSection');
                if (bookingDetails && typeof window.scrollIfNotVisibleMobile === 'function') {
                    window.scrollIfNotVisibleMobile(bookingDetails, 'start');
                }
            });
        } else {
            // NO DISPONIBLE: Se muestra el horario con su etiqueta (Pasado, Reservado o No disponible) y NO se permite reservar
            const isPast = slotStatus.isPast;
            const isBooked = Boolean(slotStatus.isBooked);
            const badgeText = slotStatus.label || (isPast ? 'Pasado' : (isBooked ? 'Reservado' : 'No disponible'));
            const badgeClass = isPast 
                ? 'bg-slate-200/80 dark:bg-slate-700/70 text-slate-500 dark:text-slate-400' 
                : (isBooked
                    ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400');
            
            slot.innerHTML = `
                <div class="flex flex-col items-center justify-center gap-0.5 w-full min-w-0" title="${isPast ? 'Horario pasado' : (isBooked ? 'Horario ya reservado por otro cliente' : 'Turno no disponible')}">
                    <span class="whitespace-nowrap font-bold text-xs leading-tight text-slate-400 dark:text-slate-500 ${isPast ? 'line-through decoration-slate-400/60' : ''}">${time}&nbsp;hs</span>
                    <span class="text-[9px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded-full ${badgeClass} leading-none max-w-full truncate">${badgeText}</span>
                </div>
            `;
            slot.className = 'time-slot unavailable flex flex-col justify-center items-center py-1.5 px-1.5 rounded-2xl text-xs font-bold opacity-65 cursor-not-allowed bg-slate-100/70 dark:bg-slate-800/40 text-slate-400 dark:text-slate-500 border border-dashed border-slate-200 dark:border-slate-700 min-h-[44px] w-full overflow-hidden select-none pointer-events-none';
        }

        timeSlotsContainer.appendChild(slot);
    });

    if (prevSelectedTime && !preservedMatchFound && typeof showToast === 'function') {
        showToast(`El horario ${prevSelectedTime} hs no está disponible para el nuevo servicio o profesional. Por favor elige otro horario.`, 'warning');
    }
}

function cal_selectDate(date) {
    cal_selectedDate = date;
    const dateString = toYYYYMMDD(date);
    cal_renderCalendar();
    const formattedDate = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).format(date);
    const formattedDateIos = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' }).format(date);

    const effectiveIsAdmin = isAdmin && !isPreviewMode;
    
    const clientBookingView = document.getElementById('clientBookingView');
    const adminDayView = document.getElementById('adminDayView');
    const adminDateText = document.getElementById('adminSelectedDateText');
    const selectedDateText = document.getElementById('selectedDateText');
    const fechaSeleccionada = document.getElementById('fechaSeleccionada');
    const dayDetailsContainer = document.getElementById('dayDetailsContainer');

    if (effectiveIsAdmin) {
        if (clientBookingView) clientBookingView.classList.add('hidden');
        if (adminDayView) {
            adminDayView.classList.remove('hidden');
            adminDayView.style.background = '';
            adminDayView.style.color = '';
        }
        
        if (adminDateText) {
            adminDateText.textContent = document.getElementById('iosAdminWeekStrip') ? formattedDateIos : formattedDate;
            adminDateText.style.color = '';
            adminDateText.style.textShadow = '';
        }
        renderIosWeekStrip('iosAdminWeekStrip', date, true);
        
        if (typeof renderAdminDayView === 'function') renderAdminDayView(dateString);
    } else {
        if (adminDayView) adminDayView.classList.add('hidden');
        const pendingBox = document.getElementById('iosAdminPendingBox');
        if (pendingBox) pendingBox.classList.add('hidden');
        if (clientBookingView) clientBookingView.classList.remove('hidden');
        if (selectedDateText) selectedDateText.textContent = formattedDate;
        const clientBadge = document.getElementById('iosClientSelectedDateBadge');
        if (clientBadge) clientBadge.textContent = formattedDateIos;
        renderIosWeekStrip('iosClientWeekStrip', date, false);
        if (fechaSeleccionada) fechaSeleccionada.value = dateString;
        if (typeof updateSelectedServicePriceDisplay === 'function') updateSelectedServicePriceDisplay();
        if (typeof cal_renderTimeSlots === 'function') cal_renderTimeSlots(false);
    }
    
    if (dayDetailsContainer) {
        dayDetailsContainer.classList.remove('hidden');
        const emptyState = document.getElementById('emptyState');
        if (emptyState) emptyState.classList.add('hidden');
        if (window.innerWidth < 1024) {
            window.scrollIfNotVisibleMobile(dayDetailsContainer, 'start');
        }
    }
}

function fetchAllAppointments() {
    return fetch('backend/obtener_agenda.php')
        .then(res => res.json())
        .then(data => {
            if (Array.isArray(data)) {
                allAppointments = data.filter(t => t && t.estado !== 'eliminado' && t.estado !== 'cancelado' && t.estado !== 'rechazado' && !window.isCalendarClassTurno(t));
            } else {
                allAppointments = [];
            }
            if (isAdmin && !isPreviewMode && document.getElementById('calendarDays')) {
                cal_renderCalendar();
            }
            if (isAdmin && cal_selectedDate && !document.getElementById('weeklyCalendarView')) {
                renderAdminDayView(toYYYYMMDD(cal_selectedDate));
            }
        })
        .catch(err => console.error('Error al obtener agenda:', err));
}

function renderAdminDayView(dateString) {
    const adminTimeSlots = document.getElementById('adminTimeSlots');
    const adminAppointmentsList = document.getElementById('adminAppointmentsList');
    
    if (!adminTimeSlots) return;

    const effectiveIsAdmin = isAdmin && !isPreviewMode;

    // 1. Filtrar turnos del día (excluyendo turnos eliminados/cancelados/rechazados y clases de alumnos)
    let appointmentsForDay = allAppointments.filter(t => t.fecha === dateString && t.estado !== 'eliminado' && t.estado !== 'cancelado' && t.estado !== 'rechazado' && !window.isCalendarClassTurno(t));
    if (window.currentUserIsProfOnlyOwn && window.currentProfOnlyOwnName) {
        appointmentsForDay = appointmentsForDay.filter(t => t.profesional && window.isSameProf(t.profesional, window.currentProfOnlyOwnName));
        globalSelectedProfessional = window.currentProfOnlyOwnName;
    } else if (globalSelectedProfessional && globalSelectedProfessional !== 'columnas' && globalSelectedProfessional !== 'todos' && globalSelectedProfessional !== 'Cualquiera' && globalSelectedProfessional !== 'Cualquiera (Sin preferencia)') {
        appointmentsForDay = appointmentsForDay.filter(t => t.profesional && window.isSameProf(t.profesional, globalSelectedProfessional));
    }
    
    // Limpiamos AMBOS contenedores
    adminTimeSlots.innerHTML = '';
    if (adminAppointmentsList) adminAppointmentsList.innerHTML = '';

    const horasOcupadas = [...(cal_bookedSlots[dateString] || []), ...window.getBreakTimes(dateString)];
    const now = new Date();
    const todayZero = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const selectedDateObj = new Date(dateString + 'T00:00:00');
    const isPastDay = selectedDateObj < todayZero;
    const isTodaySelected = (selectedDateObj.getTime() === todayZero.getTime());

    // Aviso claro si el día de hoy está cerrado
    let closedNoticeBanner = document.getElementById('adminClosedTodayBanner');
    if (isTodaySelected && !window.isWorkingDay(selectedDateObj)) {
        if (!closedNoticeBanner && adminTimeSlots.parentElement) {
            closedNoticeBanner = document.createElement('div');
            closedNoticeBanner.id = 'adminClosedTodayBanner';
            closedNoticeBanner.className = 'mb-3 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 flex items-center gap-2.5 text-xs';
            closedNoticeBanner.innerHTML = '<span class="material-symbols-outlined text-[#D11149] text-[18px] shrink-0">event_busy</span><div><strong class="text-slate-800 dark:text-slate-100 block">Hoy está cerrado.</strong><span class="text-slate-600 dark:text-slate-400">Hacé click en otro día habilitado del calendario para ver tu agenda abierta.</span></div>';
            adminTimeSlots.parentElement.insertBefore(closedNoticeBanner, adminTimeSlots);
        }
    } else if (closedNoticeBanner) {
        closedNoticeBanner.remove();
    }

    let adminInterval = 30;
    if (window.businessWebConfig?.intervalo_turnos) {
        if (window.businessWebConfig.intervalo_turnos === 'servicio') {
            const selServ = document.getElementById('serviceSelect')?.value || document.getElementById('manualServicio')?.value;
            adminInterval = getServiceDuration(selServ, globalSelectedProfessional);
        } else {
            adminInterval = parseInt(window.businessWebConfig.intervalo_turnos) || 30;
        }
    }
    generateTimeSlots(window.businessWebConfig?.hora_apertura, window.businessWebConfig?.hora_cierre, adminInterval, dateString, globalSelectedProfessional);

    const dayActionBtns = document.getElementById('adminDayActionBtns');
    if (dayActionBtns) {
        dayActionBtns.style.display = 'flex';
        const blockBtn = document.getElementById('toggleDayBlockBtn');
        if (blockBtn) {
            blockBtn.style.display = isPastDay ? 'none' : '';
        }
    }

    const mainWrapper = document.getElementById('mainCalendarWrapper');
    const calLeftCol = document.getElementById('calLeftCol');
    const calRightCol = document.getElementById('calRightCol');

    if (globalSelectedProfessional === 'columnas') {
        if (mainWrapper) {
            mainWrapper.classList.remove('max-w-5xl', 'max-w-[96%]');
            mainWrapper.classList.add('max-w-7xl');
        }
        if (calLeftCol && calRightCol) {
            calLeftCol.className = 'lg:col-span-5 xl:col-span-5 transition-all duration-500';
            calRightCol.className = 'lg:col-span-7 xl:col-span-7 transition-all duration-500';
        }
    } else {
        if (mainWrapper) {
            mainWrapper.classList.remove('max-w-[96%]', 'max-w-7xl');
            mainWrapper.classList.add('max-w-5xl');
        }
        if (calLeftCol && calRightCol) {
            calLeftCol.className = 'lg:col-span-7 transition-all duration-500';
            calRightCol.className = 'lg:col-span-5 transition-all duration-500';
        }
    }

    // Separar turnos pendientes para mostrarlos en su recuadro dedicado debajo del día
    const pendingForDay = appointmentsForDay.filter(t => t.estado === 'pendiente');
    const confirmedOrBlockedForDay = appointmentsForDay.filter(t => t.estado !== 'pendiente');

    const pendingBoxEl = document.getElementById('iosAdminPendingBox');
    const pendingListEl = document.getElementById('iosAdminPendingList');
    const pendingCountEl = document.getElementById('iosAdminPendingCount');
    if (pendingBoxEl && pendingListEl) {
        if (pendingForDay.length > 0 && effectiveIsAdmin) {
            pendingBoxEl.classList.remove('hidden');
            if (pendingCountEl) pendingCountEl.textContent = String(pendingForDay.length);
            pendingListEl.innerHTML = '';
            pendingForDay.forEach(apt => {
                const nombre = apt.cliente_nombre || ((apt.nombre || '') + ' ' + (apt.apellido || '')).trim() || 'Sin Nombre';
                const safeNombre = typeof escapeHtml === 'function' ? escapeHtml(nombre) : nombre;
                const safeServ = typeof escapeHtml === 'function' ? escapeHtml(apt.servicio || 'Sin servicio') : (apt.servicio || 'Sin servicio');
                const safeProf = apt.profesional ? (typeof escapeHtml === 'function' ? escapeHtml(apt.profesional) : apt.profesional) : '';
                const horaStr = String(apt.hora || '').substring(0, 5);
                const matchedPendingSvc = Array.isArray(services) ? services.find(s => (apt.id_servicio && s.id == apt.id_servicio) || (s.nombre && s.nombre.trim().toLowerCase() === String(apt.servicio || '').trim().toLowerCase())) : null;
                const pendingDur = parseInt(apt.duracion_minutos || apt.duracion || matchedPendingSvc?.duracion || matchedPendingSvc?.duracion_minutos || 30, 10) || 30;
                const pendingDurLabel = typeof formatDuracionText === 'function' ? formatDuracionText(pendingDur) : `${pendingDur} min`;
                const cel = apt.cliente_celular || apt.celular || '';

                const item = document.createElement('div');
                item.id = `turno-pendiente-${apt.id}`;
                item.className = 'rounded-2xl border border-amber-200/90 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/25 p-3.5 flex flex-col gap-2.5';
                item.innerHTML = `
                    <div class="flex items-start justify-between gap-2">
                        <div class="min-w-0">
                            <div class="flex items-center gap-1.5 flex-wrap">
                                <span class="inline-flex items-center gap-1 text-xs font-black text-amber-800 dark:text-amber-300 bg-amber-100 dark:bg-amber-900/50 px-2 py-0.5 rounded-lg tabular-nums">
                                    <span class="material-symbols-outlined text-[13px]">schedule</span>${horaStr} hs · ${pendingDurLabel}
                                </span>
                                ${safeProf && safeProf !== 'Cualquiera' ? `<span class="text-[11px] font-bold text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-slate-800 px-2 py-0.5 rounded-lg border border-slate-200/70 dark:border-slate-700">${safeProf}</span>` : ''}
                            </div>
                            <p class="text-sm font-extrabold text-slate-900 dark:text-white mt-1.5 break-words">${safeNombre}</p>
                            <p class="text-xs font-semibold text-slate-600 dark:text-slate-400 break-words">${safeServ}</p>
                        </div>
                    </div>
                    <div class="flex items-center gap-2 pt-1">
                        ${!isPastDay ? `
                        <button type="button" onclick="window.confirmarTurnoAdmin('${apt.id}')"
                            class="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 rounded-xl text-xs font-extrabold shadow-xs transition-colors inline-flex items-center justify-center gap-1 cursor-pointer">
                            <span class="material-symbols-outlined text-[16px]">check_circle</span> Aceptar
                        </button>` : ''}
                        ${cel ? `
                        <button type="button" onclick="window.contactarWhatsApp('${apt.id}')"
                            class="px-3 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
                            title="Escribir por WhatsApp">
                            WhatsApp
                        </button>` : ''}
                        <button type="button" onclick="window.cancelarTurnoAdmin('${apt.id}')"
                            class="px-2.5 py-2 rounded-xl text-xs font-bold bg-red-50 hover:bg-red-100 dark:bg-red-950/40 text-red-600 dark:text-red-400 border border-red-200/80 dark:border-red-900/60 transition-colors inline-flex items-center justify-center cursor-pointer"
                            title="Rechazar / Eliminar pendiente">
                            <span class="material-symbols-outlined text-[16px]">close</span>
                        </button>
                    </div>
                `;
                pendingListEl.appendChild(item);
            });
        } else {
            pendingBoxEl.classList.add('hidden');
            pendingListEl.innerHTML = '';
        }
    }

    // Alternancia iOS Timeline vs Lista/Columnas en #adminDayView
    const iosTimelineContainer = document.getElementById('iosAdminTimelineContainer');
    const adminSlotsContainer = document.getElementById('adminTimeSlotsContainer');
    const iosToggleBtn = document.getElementById('iosToggleDayModeBtn');
    const iosToggleIcon = document.getElementById('iosToggleDayModeIcon');
    const iosToggleText = document.getElementById('iosToggleDayModeText');
    const useIosTimeline = Boolean(iosTimelineContainer && globalSelectedProfessional !== 'columnas' && window.iosAdminDayMode === 'timeline');

    if (iosTimelineContainer) {
        if (useIosTimeline) {
            iosTimelineContainer.classList.remove('hidden');
            if (adminSlotsContainer) adminSlotsContainer.classList.add('hidden');
            if (adminAppointmentsList) adminAppointmentsList.classList.add('hidden');
            if (iosToggleIcon) iosToggleIcon.textContent = 'view_agenda';
            if (iosToggleText) iosToggleText.textContent = 'Lista';
            renderIosAdminTimeline(dateString, confirmedOrBlockedForDay, isPastDay, isTodaySelected);
            renderIosWeekStrip('iosAdminWeekStrip', selectedDateObj, true);
        } else {
            iosTimelineContainer.classList.add('hidden');
            if (adminSlotsContainer) adminSlotsContainer.classList.remove('hidden');
            if (adminAppointmentsList) adminAppointmentsList.classList.remove('hidden');
            if (iosToggleIcon) iosToggleIcon.textContent = 'schedule';
            if (iosToggleText) iosToggleText.textContent = 'Horario';
            renderIosWeekStrip('iosAdminWeekStrip', selectedDateObj, true);
        }
    }
    if (iosToggleBtn) {
        iosToggleBtn.style.display = (globalSelectedProfessional === 'columnas') ? 'none' : '';
    }

    // ==========================================
    // MODO COLUMNAS
    // ==========================================
    if (globalSelectedProfessional === 'columnas') {
        const uniqueProfs = getUniqueProfessionals();
        if (uniqueProfs.length === 0) uniqueProfs.push('General');

        adminTimeSlots.className = uniqueProfs.length > 2
            ? 'flex gap-2.5 overflow-x-auto pb-3 custom-scrollbar w-full min-h-[280px]'
            : 'grid grid-cols-1 sm:grid-cols-2 gap-3 w-full min-h-[280px]';

        uniqueProfs.forEach(prof => {
            const colDiv = document.createElement('div');
            colDiv.className = 'flex-1 min-w-[195px] sm:min-w-[210px] max-w-[320px] border border-slate-200 dark:border-slate-700 rounded-2xl p-2.5 bg-slate-50/80 dark:bg-slate-800/80 shadow-xs';
            colDiv.innerHTML = `<h4 class="text-center text-xs sm:text-sm font-extrabold text-slate-700 dark:text-slate-300 mb-2 border-b border-slate-200 dark:border-slate-700 pb-1.5 truncate" title="${prof}">👤 ${prof}</h4>`;

            const slotsDiv = document.createElement('div');
            slotsDiv.className = 'space-y-1.5 max-h-[380px] overflow-y-auto pr-1 custom-scrollbar';

            const profApts = appointmentsForDay.filter(a => (a.profesional && window.isSameProf(a.profesional, prof)) || (prof === 'General'));
            const profSlotOwnership = {};

            const profDur = (window.businessWebConfig?.intervalo_turnos === 'servicio' || !window.businessWebConfig?.intervalo_turnos) 
                ? getServiceDuration(null, prof) 
                : (parseInt(window.businessWebConfig?.intervalo_turnos) || 30);
            const profMatchingServ = services.find(s => String(s.profesional || '').trim().toLowerCase() === String(prof).trim().toLowerCase());
            const profCap = profMatchingServ ? (parseInt(profMatchingServ.capacidad || profMatchingServ.cupo_maximo) || 1) : 1;

            const profAvailableTimes = computeDynamicTimeSlotsForDate(
                dateString,
                prof,
                profDur,
                profCap,
                window.businessWebConfig?.hora_apertura,
                window.businessWebConfig?.hora_cierre
            );

            profApts.forEach(apt => {
                const start = apt.hora.substring(0, 5);
                const duration = parseInt(apt.duracion_minutos || apt.duracion || 30);
                const blocks = Math.ceil(duration / profDur);
                const startIndex = profAvailableTimes.findIndex(t => t.substring(0, 5) === start);
                if (startIndex !== -1) {
                    for (let i = 0; i < blocks; i++) {
                        if (startIndex + i < profAvailableTimes.length) {
                            profSlotOwnership[profAvailableTimes[startIndex + i].substring(0, 5)] = apt;
                        }
                    }
                }
            });

            profAvailableTimes.forEach(time => {
                if (window.isTimeInBreak(time, dateString)) return;
                const timeKey = time.substring(0, 5);
                const apt = profSlotOwnership[timeKey];
                const profKey = String(prof).trim().toLowerCase();
                const profBookedTimes = (cal_bookedSlots._by_prof && cal_bookedSlots._by_prof[profKey] && cal_bookedSlots._by_prof[profKey][dateString]) ? cal_bookedSlots._by_prof[profKey][dateString] : [];
                const isBooked = horasOcupadas.includes('blocked_day') || (!apt && profBookedTimes.includes(timeKey));

                const [hh, mm] = timeKey.split(':').map(Number);
                const slotDate = new Date(selectedDateObj.getFullYear(), selectedDateObj.getMonth(), selectedDateObj.getDate(), hh, mm, 0, 0);
                const isSlotInPast = isPastDay || (isTodaySelected && slotDate.getTime() <= now.getTime());

                const slotDiv = document.createElement('div');
                slotDiv.className = 'bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 shadow-2xs flex flex-col justify-between w-full mb-1.5 gap-1';

                if (apt) {
                    const isPend = apt.estado === 'pendiente';
                    const badgeClass = isPend ? 'bg-amber-200/50 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400' : (apt.estado === 'bloqueado' ? 'bg-red-200/50 text-red-800 dark:bg-red-900/30 dark:text-red-400' : 'bg-indigo-200/50 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-400');
                    const badgeText = isPend ? 'Pendiente' : (apt.estado === 'bloqueado' ? 'Bloqueado' : 'Confirmado');
                    const bgSlotClass = isPend ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800' : (apt.estado === 'bloqueado' ? 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800' : 'bg-indigo-50 dark:bg-indigo-900/20 border-indigo-200 dark:border-indigo-800');
                    const clientName = apt.cliente_nombre || (apt.nombre + ' ' + (apt.apellido || '')) || 'Sin Nombre';

                    slotDiv.className = `rounded-lg border p-1.5 shadow-2xs flex flex-col justify-between w-full mb-1.5 gap-0.5 cursor-pointer hover:shadow-md transition-all ${bgSlotClass}`;
                    
                    if (effectiveIsAdmin && apt.estado !== 'bloqueado') {
                        slotDiv.draggable = true;
                        slotDiv.title = "Arrastra para mover a otro día";
                        slotDiv.addEventListener('dragstart', (e) => {
                            e.dataTransfer.setData('text/plain', apt.id);
                            setTimeout(() => slotDiv.classList.add('opacity-50'), 0);
                        });
                        slotDiv.addEventListener('dragend', () => {
                            slotDiv.classList.remove('opacity-50');
                        });
                    }
                    
                    const aptDurMin = parseInt(apt.duracion_minutos || apt.duracion || 0, 10) || (Array.isArray(services) ? (parseInt((services.find(s => s.nombre && s.nombre.trim().toLowerCase() === String(apt.servicio || '').trim().toLowerCase()) || {}).duracion || 30, 10) || 30) : 30);
                    const aptDurLabel = (apt.estado !== 'bloqueado' && apt.servicio) ? ` · ${typeof formatDuracionText === 'function' ? formatDuracionText(aptDurMin) : aptDurMin + ' min'}` : '';
                    slotDiv.innerHTML = `
                        <div class="flex justify-between items-center w-full">
                            <span class="text-xs font-bold text-slate-700 dark:text-slate-300">${time}</span>
                            <span class="${badgeClass} text-[9px] font-bold px-1.5 py-0.5 rounded uppercase">${badgeText}</span>
                        </div>
                        <div class="text-[11px] text-slate-600 dark:text-slate-400 font-semibold truncate w-full" title="${escapeHtml(clientName)}">${escapeHtml(clientName)}</div>
                        <div class="text-[9px] opacity-80 truncate w-full">${escapeHtml(apt.servicio || "")}${aptDurLabel}</div>
                    `;
                    slotDiv.onclick = () => {
                        if (typeof window.openEditTurnoModal === 'function') {
                            window.openEditTurnoModal(apt.id);
                        }
                    };
                } else if (isBooked) {
                    slotDiv.innerHTML = `
                        <div class="flex justify-between items-center w-full">
                            <span class="text-xs font-bold text-slate-400">${time}</span>
                            <span class="bg-slate-100 dark:bg-slate-800 text-slate-400 text-[9px] font-bold px-1.5 py-0.5 rounded uppercase">Ocupado</span>
                        </div>`;
                } else if (isSlotInPast) {
                    slotDiv.innerHTML = `
                        <div class="flex justify-between items-center w-full">
                            <span class="text-xs font-bold text-slate-400">${time}</span>
                            <div class="flex items-center gap-1 shrink-0">
                                <span class="text-[9px] text-slate-400 font-medium bg-slate-100 dark:bg-slate-800/60 px-1.5 py-0.5 rounded uppercase">Pasado</span>
                                ${effectiveIsAdmin ? `
                                <button onclick="openManualTurnoModal('${time}', '${prof}')" class="slot-action-btn-add text-primary hover:text-white hover:bg-primary p-1 rounded-md transition-colors flex items-center justify-center cursor-pointer" title="Cargar turno previo (para estadísticas)">
                                    <span class="material-symbols-outlined text-[15px]">add_circle</span>
                                </button>` : ''}
                            </div>
                        </div>`;
                } else {
                    slotDiv.innerHTML = `
                        <div class="flex justify-between items-center w-full">
                            <span class="text-xs font-bold text-slate-700 dark:text-slate-300">${time}</span>
                            <div class="flex items-center gap-0.5 shrink-0">
                                <button onclick="openManualTurnoModal('${time}', '${prof}')" class="slot-action-btn-add text-primary hover:text-white hover:bg-primary p-1 rounded-md transition-colors cursor-pointer" title="Agregar turno">
                                    <span class="material-symbols-outlined text-[15px]">add_circle</span>
                                </button>
                                <button onclick="bloquearHorario('${dateString}', '${time}', '${prof}')" class="slot-action-btn-block text-slate-400 hover:text-white hover:bg-secondary p-1 rounded-md transition-colors flex items-center justify-center cursor-pointer" title="Bloquear horario">
                                    <span class="material-symbols-outlined text-[15px]">block</span>
                                </button>
                            </div>
                        </div>`;
                        
                    if (effectiveIsAdmin) {
                        slotDiv.addEventListener('dragover', (e) => {
                            e.preventDefault();
                            slotDiv.classList.add('border-primary', 'border-dashed');
                        });
                        slotDiv.addEventListener('dragleave', () => {
                            slotDiv.classList.remove('border-primary', 'border-dashed');
                        });
                        slotDiv.addEventListener('drop', (e) => {
                            e.preventDefault();
                            slotDiv.classList.remove('border-primary', 'border-dashed');
                            const aptId = e.dataTransfer.getData('text/plain');
                            if (aptId && typeof moveAppointmentToDate === 'function') moveAppointmentToDate(aptId, dateString, time);
                        });
                    }
                }
                slotsDiv.appendChild(slotDiv);
            });

            colDiv.appendChild(slotsDiv);
            adminTimeSlots.appendChild(colDiv);
        });

        if (adminAppointmentsList) {
            if (appointmentsForDay.length > 0) {
                adminAppointmentsList.innerHTML = `<h3 class="text-sm font-bold text-slate-500 uppercase tracking-widest mb-4 mt-6">Todos los Turnos del Día</h3>`;
                appointmentsForDay.forEach(apt => {
                    const isPend = apt.estado === 'pendiente';
                    const border = isPend ? 'border-amber-400' : (apt.estado === 'bloqueado' ? 'border-red-400' : 'border-green-500');
                    const nombre = apt.cliente_nombre || (apt.nombre + ' ' + (apt.apellido || '')) || 'Sin Nombre';
                    const cel = apt.cliente_celular || apt.celular || '';
                    
                    adminAppointmentsList.innerHTML += `
                        <div id="turno-${apt.id}" data-turno-id="${apt.id}" class="bg-white dark:bg-slate-800 border-l-4 ${border} rounded-xl p-4 shadow-sm flex flex-col gap-3 border border-slate-100 dark:border-slate-700 mb-3 overflow-hidden transition-all duration-300">
                            <div class="min-w-0 w-full">
                                <p class="text-xs font-bold text-slate-400 uppercase truncate">${apt.hora} hs <span class="ml-2 text-primary bg-primary/10 px-2 py-0.5 rounded-md font-semibold">👤 ${apt.profesional || 'General'}</span></p>
                                <p class="text-base font-bold text-slate-800 dark:text-slate-100 mt-1 whitespace-normal break-words">${nombre}</p>
                                <p class="text-xs text-slate-500 whitespace-normal break-words">${apt.servicio || 'Bloqueo Manual'}</p>
                            </div>
                            <div class="flex flex-wrap gap-2 w-full mt-1">
                                ${isPend && !isPastDay ? `<button onclick="confirmarTurnoAdmin('${apt.id}')" class="bg-amber-500 hover:bg-amber-600 text-white px-3 py-1.5 rounded-lg text-xs font-bold shadow-sm transition-colors flex-1">Confirmar</button>` : ''}
                                ${apt.estado !== 'bloqueado' ? `<button onclick="window.openEditTurnoModal('${apt.id}')" class="bg-slate-50 dark:bg-slate-700 hover:bg-slate-100 dark:hover:bg-slate-600 text-slate-600 dark:text-slate-300 px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-200 dark:border-slate-600 transition-colors flex-1 text-center flex items-center justify-center gap-1"><span class="material-symbols-outlined text-[14px]">edit</span> Modificar</button>` : ''}
                                ${apt.estado !== 'bloqueado' ? `<button onclick="contactarWhatsApp('${cel}', '${nombre}')" class="bg-slate-50 dark:bg-slate-700 hover:bg-slate-100 dark:hover:bg-slate-600 text-slate-600 dark:text-slate-300 px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-200 dark:border-slate-600 transition-colors flex-1 text-center">WhatsApp</button>` : ''}
                                <button onclick="cancelarTurnoAdmin('${apt.id}')" class="text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors flex-1 flex items-center justify-center gap-1"><span class="material-symbols-outlined text-[16px]">delete</span> Cancelar</button>
                            </div>
                        </div>`;
                });
            } else {
                adminAppointmentsList.innerHTML = `
                    <div class="flex flex-col items-center justify-center p-8 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 mt-6">
                        <span class="material-symbols-outlined text-3xl text-slate-300 mb-2">event_busy</span>
                        <p class="text-center text-slate-400 text-sm font-medium">No hay turnos registrados para este día.</p>
                    </div>`;
            }
        }
        return;
    }

    // ==========================================
    // MODO ESTÁNDAR
    // ==========================================
    adminTimeSlots.className = 'space-y-2 max-h-[300px] overflow-y-auto pr-2 border border-slate-800 rounded-xl p-2 custom-scrollbar';
    
    if (globalSelectedProfessional && globalSelectedProfessional !== 'Cualquiera (Sin preferencia)' && globalSelectedProfessional !== '') {
        appointmentsForDay = appointmentsForDay.filter(t => t.profesional === globalSelectedProfessional);
    }

    // 2. Mapear dueños de slots (propagación de duración)
    const slotOwnership = {};
    const selDur = (typeof selectedDuration !== 'undefined' && selectedDuration > 0) ? selectedDuration : 30;
    
    appointmentsForDay.forEach(apt => {
        const start = apt.hora.substring(0, 5);
        const duration = parseInt(apt.duracion_minutos || apt.duracion || 30);
        const blocks = Math.ceil(duration / adminInterval);
        const startIndex = cal_availableTimes.findIndex(t => t.substring(0, 5) === start);
        if (startIndex !== -1) {
            for (let i = 0; i < blocks; i++) {
                if (startIndex + i < cal_availableTimes.length) {
                    slotOwnership[cal_availableTimes[startIndex + i].substring(0, 5)] = apt;
                }
            }
        }
    });

    // --- PARTE A: GRILLA DE HORARIOS (Uno debajo del otro) ---
    cal_availableTimes.forEach(time => {
        if (window.isTimeInBreak(time, dateString)) return;
        const timeKey = time.substring(0, 5);
        const isBooked = horasOcupadas.includes(timeKey);
        const apt = slotOwnership[timeKey];
        
        const [hh, mm] = timeKey.split(':').map(Number);
        const slotDate = new Date(selectedDateObj.getFullYear(), selectedDateObj.getMonth(), selectedDateObj.getDate(), hh, mm, 0, 0);
        const isSlotInPast = isPastDay || (isTodaySelected && slotDate.getTime() <= now.getTime());

        const slotDiv = document.createElement('div');
        // Usamos w-full y mb-2 para asegurar que estén uno debajo del otro ocupando todo el ancho
        slotDiv.className = 'bg-white rounded-xl border border-slate-200 p-3 shadow-sm flex items-center justify-between w-full mb-2';

        if (isBooked || apt) {
            if (apt) {
                const isPend = apt.estado === 'pendiente';
                const bgClass = isPend ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-indigo-50 border-indigo-200 text-indigo-800';
                const badgeClass = isPend ? 'bg-amber-200/50 text-amber-800' : 'bg-indigo-200/50 text-indigo-800';
                const badgeText = isPend ? 'Pendiente' : 'Confirmado';
                const clientName = apt.cliente_nombre || (apt.nombre + ' ' + (apt.apellido || '')) || 'Sin Nombre';

                slotDiv.className = `rounded-xl border p-3 shadow-sm flex flex-col w-full mb-2 cursor-pointer hover:shadow-md transition-all ${bgClass}`;
                
                if (effectiveIsAdmin && apt.estado !== 'bloqueado') {
                    slotDiv.draggable = true;
                    slotDiv.title = "Arrastra para mover a otro día";
                    slotDiv.addEventListener('dragstart', (e) => {
                        e.dataTransfer.setData('text/plain', apt.id);
                        setTimeout(() => slotDiv.classList.add('opacity-50'), 0);
                    });
                    slotDiv.addEventListener('dragend', () => {
                        slotDiv.classList.remove('opacity-50');
                    });
                }
                
                slotDiv.innerHTML = `
                    <div class="flex justify-between items-center w-full mb-1">
                        <span class="text-sm font-bold">${time}</span>
                        <span class="text-[9px] font-bold px-2 py-0.5 rounded uppercase ${badgeClass}">${badgeText}</span>
                    </div>
                    <div class="text-xs font-bold truncate w-full" title="${escapeHtml(clientName)}">${escapeHtml(clientName)}</div>
                    <div class="text-[10px] opacity-80 truncate w-full">${escapeHtml(apt.servicio || "")}</div>
                `;
                slotDiv.onclick = () => {
                    if (typeof window.openEditTurnoModal === 'function') {
                        window.openEditTurnoModal(apt.id);
                    }
                };
            } else if (isBooked) {
                slotDiv.innerHTML = `<span class="text-sm font-bold text-slate-400">${time}</span><span class="bg-slate-100 text-slate-500 text-[10px] font-bold px-2 py-0.5 rounded-md uppercase">Ocupado</span>`;
            }
        } else if (isSlotInPast) {
            slotDiv.innerHTML = `
                <span class="text-sm font-bold text-slate-400">${time}</span>
                <div class="flex items-center gap-1.5 shrink-0">
                    <span class="text-[10px] text-slate-400 font-medium bg-slate-100 dark:bg-slate-800/60 px-2 py-0.5 rounded uppercase">Pasado</span>
                    ${effectiveIsAdmin ? `
                    <button onclick="openManualTurnoModal('${time}')" class="slot-action-btn-add text-primary hover:text-white hover:bg-primary p-1.5 rounded-lg transition-colors flex items-center justify-center cursor-pointer" title="Cargar turno previo (para estadísticas)">
                        <span class="material-symbols-outlined text-[18px]">add_circle</span>
                    </button>` : ''}
                </div>`;
        } else {
            // Se añaden clases de flex center para forzar que los botones SIEMPRE se vean
            slotDiv.innerHTML = `
                <span class="text-sm font-bold text-slate-700">${time}</span>
                <div class="flex items-center gap-3 shrink-0">
                    <button onclick="openManualTurnoModal('${time}')" class="slot-action-btn-add text-primary hover:text-white hover:bg-primary p-1.5 rounded-lg transition-colors flex items-center justify-center cursor-pointer" title="Agregar turno">
                        <span class="material-symbols-outlined text-[20px]">add_circle</span>
                    </button>
                    <button onclick="bloquearHorario('${dateString}', '${time}')" class="slot-action-btn-block text-slate-400 hover:text-white hover:bg-secondary p-1.5 rounded-lg transition-colors flex items-center justify-center cursor-pointer" title="Bloquear horario">
                        <span class="material-symbols-outlined text-[20px]">block</span>
                    </button>
                </div>`;
                    
                if (effectiveIsAdmin) {
                    slotDiv.addEventListener('dragover', (e) => {
                        e.preventDefault();
                        slotDiv.classList.add('border-primary', 'border-dashed');
                    });
                    slotDiv.addEventListener('dragleave', () => {
                        slotDiv.classList.remove('border-primary', 'border-dashed');
                    });
                    slotDiv.addEventListener('drop', (e) => {
                        e.preventDefault();
                        slotDiv.classList.remove('border-primary', 'border-dashed');
                        const aptId = e.dataTransfer.getData('text/plain');
                        if (aptId && typeof moveAppointmentToDate === 'function') moveAppointmentToDate(aptId, dateString, time);
                    });
                }
        }
        adminTimeSlots.appendChild(slotDiv);
    });

    // --- PARTE B: LISTADO DE TURNOS (En su propio contenedor abajo) ---
    if (adminAppointmentsList) {
        if (appointmentsForDay.length > 0) {
            adminAppointmentsList.innerHTML = `<h3 class="text-sm font-bold text-slate-500 uppercase tracking-widest mb-4">Turnos del Día</h3>`;
            
            appointmentsForDay.forEach(apt => {
                const isPend = apt.estado === 'pendiente';
                const border = isPend ? 'border-amber-400' : (apt.estado === 'bloqueado' ? 'border-red-400' : 'border-green-500');
                const nombre = apt.cliente_nombre || (apt.nombre + ' ' + (apt.apellido || '')) || 'Sin Nombre';
                const cel = apt.cliente_celular || apt.celular || '';
                
                adminAppointmentsList.innerHTML += `
                    <div id="turno-${apt.id}" data-turno-id="${apt.id}" class="bg-white border-l-4 ${border} rounded-xl p-4 shadow-sm flex flex-col gap-3 border border-slate-100 mb-3 overflow-hidden transition-all duration-300">
                        <div class="min-w-0 w-full">
                            <p class="text-xs font-bold text-slate-400 uppercase truncate">${apt.hora} hs</p>
                            <p class="text-base font-bold text-slate-800 mt-1 whitespace-normal break-words">${nombre}</p>
                            <p class="text-xs text-slate-500 whitespace-normal break-words">${apt.servicio || 'Bloqueo Manual'}</p>
                        </div>
                        <div class="flex flex-wrap gap-2 w-full mt-1">
                            ${isPend && !isPastDay ? `<button onclick="confirmarTurnoAdmin('${apt.id}')" class="bg-amber-500 hover:bg-amber-600 text-white px-3 py-1.5 rounded-lg text-xs font-bold shadow-sm transition-colors flex-1">Confirmar</button>` : ''}
                            ${apt.estado !== 'bloqueado' ? `<button onclick="window.openEditTurnoModal('${apt.id}')" class="bg-slate-50 hover:bg-slate-100 text-slate-600 px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-200 transition-colors flex-1 text-center flex items-center justify-center gap-1"><span class="material-symbols-outlined text-[14px]">edit</span> Modificar</button>` : ''}
                            ${apt.estado !== 'bloqueado' ? `<button onclick="window.contactarWhatsApp('${apt.id}')" class="bg-slate-50 hover:bg-slate-100 text-slate-600 px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-200 transition-colors flex-1 text-center">WhatsApp</button>` : ''}
                            <button onclick="cancelarTurnoAdmin('${apt.id}')" class="text-red-500 hover:bg-red-50 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors flex-1 flex items-center justify-center gap-1"><span class="material-symbols-outlined text-[16px]">delete</span> Cancelar</button>
                        </div>
                    </div>`;
            });
        } else {
            adminAppointmentsList.innerHTML = `
                <div class="flex flex-col items-center justify-center p-8 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                    <span class="material-symbols-outlined text-3xl text-slate-300 mb-2">event_busy</span>
                    <p class="text-center text-slate-400 text-sm font-medium">No hay turnos registrados para este día.</p>
                </div>`;
        }
    }
}

// cancelarTurnoAdmin removida por estar centralizada en script.js

window.moveAppointmentToDate = function(aptId, newDateStr, newTimeStr = null) {
    const apt = allAppointments.find(a => String(a.id) === String(aptId));
    if (!apt) return;
    if (apt.fecha === newDateStr && (!newTimeStr || apt.hora.substring(0,5) === newTimeStr)) return; // Mismo día y hora
    
    const fParts = newDateStr.split('-');
    const newDateDisplay = `${fParts[2]}/${fParts[1]}/${fParts[0]}`;

    let confirmMsg = `¿Deseas mover el turno de <strong>${apt.cliente_nombre || apt.nombre}</strong> al día <strong>${newDateDisplay}</strong> conservando su horario original de las ${apt.hora.substring(0,5)} hs?`;
    if (newTimeStr) confirmMsg = `¿Deseas mover el turno de <strong>${apt.cliente_nombre || apt.nombre}</strong> al día <strong>${newDateDisplay}</strong> a las <strong>${newTimeStr} hs</strong>?`;

    showConfirm('Mover Turno', 
        confirmMsg, 
        'Sí, mover', 'bg-primary hover:bg-primary/90', 
        () => {
            const formData = new FormData();
            formData.append('id_turno', aptId);
            formData.append('nueva_fecha', newDateStr);
            if (newTimeStr) formData.append('nueva_hora', newTimeStr);

            return fetch('backend/mover_turno.php', { method: 'POST', body: formData })
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    if (typeof showToast === 'function') showToast('Turno movido exitosamente', 'success');
                    window.refreshCalendarData();
                } else {
                    if (typeof showToast === 'function') showToast(data.error || 'No se pudo mover el turno.', 'error');
                }
            }).catch(() => {
                if (typeof showToast === 'function') showToast('Error de conexión', 'error');
            });
        }
    );
};

function toggleDayBlock(dateString, block) {
    const title = block ? 'Bloquear Día' : 'Desbloquear Día';
    const msg = block ? '¿Estás seguro de que deseas bloquear este día? Los clientes no podrán solicitar nuevos turnos.' : '¿Deseas volver a habilitar este día para que reciba turnos?';
    const btnColor = block ? 'bg-red-500 hover:bg-red-600' : 'bg-green-500 hover:bg-green-600';
    const btnText = block ? 'Bloquear' : 'Desbloquear';

    showConfirm(title, msg, btnText, btnColor, () => {
        const toggleBtn = document.getElementById('toggleDayBlockBtn');
        if (toggleBtn) {
            toggleBtn.disabled = true;
            toggleBtn.textContent = 'Procesando...';
            toggleBtn.classList.add('opacity-70', 'cursor-not-allowed');
        }

        const isGeneralBlock = cal_bookedSlots[dateString] && cal_bookedSlots[dateString].includes('blocked_day');
        const action = block ? 'block_day' : 'unblock_day';
        let bodyParams = `fecha=${dateString}&action=${action}`;
        
        if (block) {
            if (typeof globalSelectedProfessional !== 'undefined' && globalSelectedProfessional !== '' && globalSelectedProfessional !== 'columnas') {
                bodyParams += `&profesional=${encodeURIComponent(globalSelectedProfessional)}`;
            }
        } else {
            if (!isGeneralBlock && typeof globalSelectedProfessional !== 'undefined' && globalSelectedProfessional !== '' && globalSelectedProfessional !== 'columnas') {
                bodyParams += `&profesional=${encodeURIComponent(globalSelectedProfessional)}`;
            }
        }

        return fetch('backend/gestionar_turnos.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: bodyParams
        })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                showToast(block ? 'Día bloqueado exitosamente' : 'Día desbloqueado exitosamente', 'success');
                window.refreshCalendarData();
            } else {
                showToast(data.error || 'No se pudo realizar la operación.', 'error');
                if (cal_selectedDate && !document.getElementById('weeklyCalendarView')) renderAdminDayView(toYYYYMMDD(cal_selectedDate));
            }
        })
        .catch(err => {
            showToast('Error de conexión.', 'error');
            if (cal_selectedDate && !document.getElementById('weeklyCalendarView')) renderAdminDayView(toYYYYMMDD(cal_selectedDate));
        });
    });
}

function openManualTurnoModal(preselectedTime = null, preselectedProf = null) {
    if (!cal_selectedDate) {
        alert("Selecciona un día en el calendario primero.");
        return;
    }
    const isEvent = preselectedTime && typeof preselectedTime === 'object';
    let timeToSelect = isEvent ? null : preselectedTime;
    const fechaActual = toYYYYMMDD(cal_selectedDate);
    document.getElementById('manualFecha').value = fechaActual;

    const sched = window.getDayScheduleTramos(fechaActual);
    const validTramos = (sched && !sched.isClosed && Array.isArray(sched.tramos)) ? sched.tramos : [];

    // Validar que el horario preseleccionado pertenezca a los tramos de atención del negocio
    if (timeToSelect && validTramos.length > 0) {
        const [th, tm] = timeToSelect.split(':').map(Number);
        const tMins = th * 60 + tm;
        const isValidTime = validTramos.some(tr => tMins >= tr.start && tMins < tr.end);
        if (!isValidTime) {
            timeToSelect = null;
        }
    } else if (validTramos.length === 0) {
        timeToSelect = null;
    }
    
    let adminInterval = 30;
    if (window.businessWebConfig && window.businessWebConfig.intervalo_turnos && window.businessWebConfig.intervalo_turnos !== 'servicio') {
        adminInterval = parseInt(window.businessWebConfig.intervalo_turnos) || 30;
    }
    const profToSelect = preselectedProf || globalSelectedProfessional;
    generateTimeSlots(window.businessWebConfig?.hora_apertura, window.businessWebConfig?.hora_cierre, adminInterval, fechaActual, profToSelect);
    
    const horasOcupadas = [...(cal_bookedSlots[fechaActual] || []), ...window.getBreakTimes(fechaActual)];
    const simultaneos = window.businessWebConfig?.turnos_simultaneos === 'si';

    const now = new Date();
    const todayZero = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const selectedDateObj = new Date(fechaActual + 'T00:00:00');
    const isPastDay = selectedDateObj < todayZero;
    const isTodaySelected = (selectedDateObj.getTime() === todayZero.getTime());

    const horaSelect = document.getElementById('manualHora');
    const saveBtn = document.querySelector('#manualTurnoForm button[type="submit"]');
    horaSelect.innerHTML = '';

    const profSelect = document.getElementById('manualProfesional');
    if (profSelect) {
        profSelect.innerHTML = '';
        if (window.currentUserIsProfOnlyOwn && window.currentProfOnlyOwnName) {
            profSelect.innerHTML = `<option value="${escapeHtml(window.currentProfOnlyOwnName)}" selected>${escapeHtml(window.currentProfOnlyOwnName)}</option>`;
            profSelect.disabled = true;
        } else {
            profSelect.disabled = false;
            const uniqueProfs = getUniqueProfessionals();
            uniqueProfs.forEach(p => {
                const sel = profToSelect === p ? 'selected' : '';
                profSelect.innerHTML += `<option value="${p}" ${sel}>${p}</option>`;
            });
        }
    }

    const servSelect = document.getElementById('manualServicio');
    servSelect.innerHTML = '';
    const uniqueServs = [...new Set(services.map(s => s.nombre))];
    uniqueServs.forEach(s => servSelect.innerHTML += `<option value="${s}">${s}</option>`);

    const updateManualHoursForService = () => {
        const curServ = servSelect.value;
        const curProf = profSelect.value || profToSelect;
        const curDur = getServiceDuration(curServ, curProf);
        const curMatching = services.find(s => String(s.nombre || '').trim().toLowerCase() === String(curServ || '').trim().toLowerCase() && (!curProf || curProf === 'Cualquiera' || curProf === 'Cualquiera (Sin preferencia)' || String(s.profesional || '').trim().toLowerCase() === String(curProf || '').trim().toLowerCase()))
            || services.find(s => String(s.nombre || '').trim().toLowerCase() === String(curServ || '').trim().toLowerCase());
        const curCap = curMatching ? (parseInt(curMatching.capacidad || curMatching.cupo_maximo, 10) || 1) : 1;
        const curSched = window.getDayScheduleTramos(fechaActual, curMatching || null);
        const curValidTramos = (curSched && !curSched.isClosed && Array.isArray(curSched.tramos)) ? curSched.tramos : [];
        const prevSelectedTime = horaSelect.value || timeToSelect;
        const dynamicTimes = computeDynamicTimeSlotsForDate(fechaActual, curProf, curDur, curCap, window.businessWebConfig?.hora_apertura, window.businessWebConfig?.hora_cierre, curMatching || null);
        horaSelect.innerHTML = '';

        if (curValidTramos.length === 0 || dynamicTimes.length === 0) {
            horaSelect.innerHTML = '<option value="" disabled selected>Día cerrado / Sin horarios para este servicio</option>';
            if (saveBtn) {
                saveBtn.disabled = true;
                saveBtn.classList.add('opacity-50', 'pointer-events-none');
            }
            return;
        }

        if (saveBtn) {
            saveBtn.disabled = false;
            saveBtn.classList.remove('opacity-50', 'pointer-events-none');
        }

        const timesToRender = [...dynamicTimes];
        if (prevSelectedTime && !timesToRender.includes(prevSelectedTime)) {
            const [ph, pm] = String(prevSelectedTime).split(':').map(Number);
            if (!isNaN(ph) && !isNaN(pm)) {
                const pMins = ph * 60 + pm;
                const fitsInTramo = curValidTramos.some(tr => pMins >= tr.start && (pMins + curDur) <= tr.end);
                if (fitsInTramo && !window.isTimeInBreak(prevSelectedTime, fechaActual)) {
                    timesToRender.push(prevSelectedTime);
                    timesToRender.sort((a, b) => a.localeCompare(b));
                }
            }
        }

        const renderedEnabledTimes = [];
        timesToRender.forEach(t => {
            const [hh, mm] = t.split(':').map(Number);
            const tmTotal = hh * 60 + mm;
            // Restricción estricta: Solo horarios dentro de los tramos configurados del servicio / negocio
            const isInsideBusinessHours = curValidTramos.some(tr => tmTotal >= tr.start && (tmTotal + curDur) <= tr.end);
            if (!isInsideBusinessHours) return;
            if (window.isTimeInBreak(t, fechaActual)) return;

            const timeKey = t.substring(0, 5);
            const isOccupied = horasOcupadas.includes(timeKey);
            const slotDate = new Date(selectedDateObj.getFullYear(), selectedDateObj.getMonth(), selectedDateObj.getDate(), hh, mm, 0, 0);
            const isPastSlot = isPastDay || (isTodaySelected && slotDate.getTime() <= now.getTime());
            const isSlotDisabled = (!simultaneos && isOccupied);
            const isDisabled = isSlotDisabled ? 'disabled' : '';
            const suffix = isOccupied ? ' (Ocupado)' : (isPastSlot ? ' (Horario previo)' : '');
            const isSelected = (!isSlotDisabled && t === prevSelectedTime) ? 'selected' : '';
            if (!isSlotDisabled) renderedEnabledTimes.push({ t, mins: tmTotal });
            horaSelect.innerHTML += `<option value="${t}" ${isSelected} ${isDisabled}>${t}${suffix}</option>`;
        });

        // Si el horario clickeado no quedó seleccionado exactamente, elegir el horario disponible más cercano
        if (prevSelectedTime && horaSelect.value !== prevSelectedTime && renderedEnabledTimes.length > 0) {
            const [ph, pm] = String(prevSelectedTime).split(':').map(Number);
            if (!isNaN(ph) && !isNaN(pm)) {
                const targetM = ph * 60 + pm;
                let closest = renderedEnabledTimes[0];
                let minDiff = Math.abs(closest.mins - targetM);
                renderedEnabledTimes.forEach(item => {
                    const diff = Math.abs(item.mins - targetM);
                    if (diff < minDiff) {
                        minDiff = diff;
                        closest = item;
                    }
                });
                horaSelect.value = closest.t;
            }
        }

        if (horaSelect.options.length === 0) {
            horaSelect.innerHTML = '<option value="" disabled selected>Sin horarios disponibles para este servicio</option>';
            if (saveBtn) {
                saveBtn.disabled = true;
                saveBtn.classList.add('opacity-50', 'pointer-events-none');
            }
        }
    };
    servSelect.onchange = updateManualHoursForService;
    profSelect.onchange = updateManualHoursForService;
    updateManualHoursForService();

    const modal = document.getElementById('manualTurnoModal');
    const content = document.getElementById('manualTurnoModalContent');
    setManualModalMode('turno');
    modal.classList.remove('hidden');
    setTimeout(() => { modal.classList.remove('opacity-0'); content.classList.remove('scale-95'); }, 10);
}

function closeManualTurnoModal() {
    const modal = document.getElementById('manualTurnoModal');
    const content = document.getElementById('manualTurnoModalContent');
    modal.classList.add('opacity-0');
    content.classList.add('scale-95');
    setTimeout(() => { modal.classList.add('hidden'); document.getElementById('manualTurnoForm').reset(); }, 300);
}

function setManualModalMode(mode) {
    const actionInput = document.getElementById('manualAction');
    const fields = document.getElementById('manualTurnoFields');
    const tabTurno = document.getElementById('tabManualTurno');
    const tabBlock = document.getElementById('tabManualBlock');

    if (mode === 'turno') {
        actionInput.value = 'add_manual';
        fields.classList.remove('hidden');
        document.getElementById('manualNombre').required = true;
        document.getElementById('manualApellido').required = true;
        document.getElementById('manualCelular').required = true;
        document.getElementById('manualServicio').required = true;
        tabTurno.className = 'flex-1 py-2 text-sm font-bold rounded-lg bg-white dark:bg-slate-800 shadow-sm text-primary';
        tabBlock.className = 'flex-1 py-2 text-sm font-bold rounded-lg text-slate-500 hover:text-slate-300';
    } else {
        actionInput.value = 'block_time';
        fields.classList.add('hidden');
        document.getElementById('manualNombre').required = false;
        document.getElementById('manualApellido').required = false;
        document.getElementById('manualCelular').required = false;
        document.getElementById('manualServicio').required = false;
        tabBlock.className = 'flex-1 py-2 text-sm font-bold rounded-lg bg-white dark:bg-slate-800 shadow-sm text-primary';
        tabTurno.className = 'flex-1 py-2 text-sm font-bold rounded-lg text-slate-500 hover:text-slate-300';
    }
}

function fetchTeamProfessionals() {
    const queryParam = negocioSlug ? `?n=${negocioSlug}` : '';
    return fetch('backend/gestionar_profesionales.php' + queryParam)
        .then(res => res.json())
        .then(data => {
            const list = Array.isArray(data)
                ? data
                : (Array.isArray(data?.data)
                    ? data.data
                    : (Array.isArray(data?.profesionales) ? data.profesionales : []));
            window.teamProfessionalsRaw = list;
            teamProfessionals = list
                .map(p => (typeof p === 'string' ? p : (p.nombre_completo || p.nombre || '')).trim())
                .filter(n => n !== '');
        })
        .catch(() => {});
}

window.formatProfDisplayNames = function(profsList) {
    if (!Array.isArray(profsList)) return {};
    
    // Contar ocurrencias de cada primer nombre normalizado
    const firstNameCounts = {};
    profsList.forEach(fullName => {
        if (!fullName || typeof fullName !== 'string') return;
        const norm = window.normalizeProfName(fullName);
        if (!norm) return;
        const first = norm.split(/\s+/)[0];
        firstNameCounts[first] = (firstNameCounts[first] || 0) + 1;
    });

    const displayMap = {};
    profsList.forEach(fullName => {
        if (!fullName || typeof fullName !== 'string') return;
        const clean = fullName.trim();
        const parts = clean.split(/\s+/).filter(Boolean);
        if (parts.length === 0) return;
        
        const firstName = parts[0];
        const normFirst = window.normalizeProfName(firstName);
        
        // Si hay más de un profesional distinto con este mismo primer nombre (ej. Marcos Gómez y Marcos Pérez),
        // mostramos Nombre y Apellido para distinguirlos. De lo contrario, SOLO el primer nombre (ej: Marcos)!
        if (firstNameCounts[normFirst] > 1 && parts.length > 1) {
            displayMap[clean] = clean;
        } else {
            displayMap[clean] = firstName;
        }
    });

    return displayMap;
};

function getUniqueProfessionals() {
    const invalidNames = ['', 'cualquiera', 'cualquiera (sin preferencia)', 'todos', 'sin asignar', 'agendatina demo', 'agendatina'];

    const teamAll = (teamProfessionals || [])
        .map(t => (typeof t === 'string' ? t : (t.nombre_completo || t.nombre || '')).trim())
        .filter(t => t && !invalidNames.includes(window.normalizeProfName(t)));

    // 1. Profesionales de servicios configurados
    const serviceProfs = (services || [])
        .map(s => (s.profesional || '').trim())
        .filter(p => p && !invalidNames.includes(window.normalizeProfName(p)));

    // 2. Profesionales que tienen turnos activos
    const aptProfs = (allAppointments || [])
        .filter(a => a && a.estado !== 'eliminado' && a.estado !== 'cancelado' && a.estado !== 'rechazado')
        .map(a => (a.profesional || '').trim())
        .filter(p => p && !invalidNames.includes(window.normalizeProfName(p)));

    // 3. Si contamos con el listado oficial de equipo activo, filtrar exclusivamente integrantes vigentes
    const resolveToTeam = (rawList) => {
        if (teamAll.length === 0) return rawList;
        return rawList
            .map(p => teamAll.find(tp => window.isSameProf(tp, p)) || null)
            .filter(Boolean);
    };

    const validServiceProfs = resolveToTeam(serviceProfs);
    const validAptProfs = resolveToTeam(aptProfs);
    const teamProfsList = teamAll;

    const candidateProfs = [...teamProfsList, ...validServiceProfs, ...validAptProfs];
    
    // Deduplicar respetando coincidencias (ej: Marcos vs Marcos Gómez)
    const unique = [];
    candidateProfs.forEach(p => {
        const existingIdx = unique.findIndex(u => window.isSameProf(u, p));
        if (existingIdx === -1) {
            unique.push(p);
        } else {
            // Guardamos la versión con nombre completo si la hay
            if (p.includes(' ') && !unique[existingIdx].includes(' ')) {
                unique[existingIdx] = p;
            }
        }
    });
    return unique;
}

window.isCalendarService = function(s) {
    if (!s) return false;
    if (s.tipo_servicio === 'alumnos') return false;
    if (!s.tipo_servicio && (parseInt(s.cupo_maximo, 10) > 1 || parseInt(s.capacidad, 10) > 1)) return false;
    return true;
};

function fetchServices() {
    const queryParam = negocioSlug ? `?n=${negocioSlug}` : '';
    Promise.all([
        fetch('backend/gestionar_servicios.php' + queryParam).then(res => res.json()).catch(() => []),
        fetchTeamProfessionals()
    ]).then(([servData]) => {
        if (Array.isArray(servData)) {
            services = servData.filter(window.isCalendarService);
        } else {
            services = [];
        }
        checkEmptyServicesNotice();
        populateServiceSelect();
        populateCalendarViewFilter();
        if (isAdmin) renderServicesList();
        
        const profDatalist = document.getElementById('profesionalesList');
        if (profDatalist) {
            profDatalist.innerHTML = '';
            const uniqueProfs = getUniqueProfessionals();
            uniqueProfs.forEach(p => profDatalist.innerHTML += `<option value="${p}">`);
        }
        
        if (document.getElementById('weeklyCalendarView')) {
            if (false) initWizard();
        } else if (typeof cal_selectedDate !== 'undefined' && cal_selectedDate) {
            if (isAdmin && !isPreviewMode && typeof renderAdminDayView === 'function') {
                renderAdminDayView(toYYYYMMDD(cal_selectedDate));
            } else if (typeof cal_renderTimeSlots === 'function') {
                cal_renderTimeSlots();
            }
        }
        if (document.getElementById('weeklyCalendarView')) {
            initWizard();
        }

        const gl = document.getElementById('globalLoader');
        if (gl) {
            gl.classList.add('opacity-0');
            setTimeout(() => gl.classList.add('hidden'), 150);
        }
    });
}

function checkEmptyServicesNotice() {
    const isOwnerOrAdmin = isAdmin || sessionStorage.getItem('agendatina_session') === 'active' || (!negocioSlug);

    const existingModal = document.getElementById('noServicesWarningModal');
    const existingBanner = document.getElementById('noServicesWarningBanner');
    const weeklyView = document.getElementById('weeklyCalendarView');
    const monthlyMain = document.getElementById('mainCalendarWrapper');
    const appRoot = typeof window.getCalendarAppRoot === 'function' ? window.getCalendarAppRoot(negocioSlug) : '';

    if (!services || services.length === 0) {
        if (weeklyView) weeklyView.classList.add('hidden');
        if (monthlyMain) monthlyMain.classList.add('hidden');

        // 1. Inyectar Banner visual bloqueando el calendario cuando no hay servicios de calendario
        if (!existingBanner) {
            const banner = document.createElement('div');
            banner.id = 'noServicesWarningBanner';
            banner.className = 'max-w-2xl mx-auto my-10 p-6 sm:p-8 bg-white/95 dark:bg-slate-900/95 border-2 border-dashed border-amber-300 dark:border-amber-600/50 rounded-3xl flex flex-col items-center text-center gap-4 shadow-xl';
            banner.innerHTML = `
                <div class="w-16 h-16 rounded-2xl bg-white border-2 border-amber-200 text-amber-600 flex items-center justify-center shrink-0 shadow-sm">
                    <span class="material-symbols-outlined text-4xl">event_busy</span>
                </div>
                <div>
                    <h4 class="font-extrabold text-slate-900 dark:text-white text-lg sm:text-xl font-display">No hay servicios configurados para el Calendario</h4>
                    <p class="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                        ${isOwnerOrAdmin
                            ? 'Para acceder y usar el calendario de turnos necesitás tener al menos un servicio configurado con destino <strong>Calendario</strong>. Los servicios exclusivos de <strong>Cupos / Alumnos</strong> se gestionan desde el módulo de Alumnos y no se muestran aquí.'
                            : 'Este establecimiento aún no tiene servicios disponibles para reservar turnos en el calendario.'}
                    </p>
                </div>
                ${isOwnerOrAdmin ? `
                    <div class="flex flex-col sm:flex-row gap-3 w-full sm:w-auto mt-2">
                        <a href="${appRoot}dashboard.html" class="px-5 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-2xl text-xs transition-all flex items-center justify-center gap-1.5">
                            <span class="material-symbols-outlined text-[18px]">arrow_back</span> Volver al Panel
                        </a>
                        <a href="${appRoot}servicios.html" class="px-6 py-3 bg-[#d11149] hover:bg-[#d11149]/90 text-white font-extrabold rounded-2xl text-xs transition-all shadow-md shadow-[#d11149]/20 flex items-center justify-center gap-1.5 hover:scale-[1.02] active:scale-95">
                            <span class="material-symbols-outlined text-[18px]">add_task</span> Crear Servicio para Calendario
                        </a>
                    </div>
                ` : ''}
            `;

            if (weeklyView && weeklyView.parentElement) {
                weeklyView.parentElement.insertBefore(banner, weeklyView);
            } else if (monthlyMain && monthlyMain.parentElement) {
                monthlyMain.parentElement.insertBefore(banner, monthlyMain);
            } else {
                const header = document.querySelector('header');
                if (header && header.nextSibling) {
                    header.parentNode.insertBefore(banner, header.nextSibling);
                }
            }
        }

        // 2. Si es Admin o Dueño, mostrar modal bloqueante sin permitir bypass al calendario vacío
        if (isOwnerOrAdmin) {
            if (!existingModal) {
                const modal = document.createElement('div');
                modal.id = 'noServicesWarningModal';
                modal.className = 'fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[10000] flex items-center justify-center p-4 transition-opacity duration-300';
                modal.innerHTML = `
                    <div class="bg-white rounded-3xl p-6 sm:p-8 max-w-md w-full text-center shadow-2xl border border-slate-100 transform scale-100 transition-all relative overflow-hidden">
                        <div class="w-16 h-16 rounded-3xl bg-white border-2 border-amber-200 text-amber-600 flex items-center justify-center mx-auto mb-4 shadow-sm">
                            <span class="material-symbols-outlined text-4xl">add_task</span>
                        </div>
                        <h3 class="text-xl font-extrabold text-slate-900 mb-2 font-display">¡Crea tu Primer Servicio de Calendario!</h3>
                        <p class="text-xs sm:text-sm text-slate-600 mb-6 leading-relaxed">
                            No tenés ningún servicio configurado para el Calendario (los servicios de Cupos/Alumnos no se muestran aquí). Creá al menos un servicio de calendario para habilitar esta sección.
                        </p>
                        <div class="flex flex-col sm:flex-row gap-3">
                            <a href="${appRoot}dashboard.html" class="flex-1 py-3 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-2xl text-xs transition-colors flex items-center justify-center gap-1.5">
                                <span class="material-symbols-outlined text-[16px]">arrow_back</span> Volver al Panel
                            </a>
                            <a href="${appRoot}servicios.html" class="flex-1 py-3 px-4 bg-[#d11149] hover:bg-[#d11149]/90 text-white font-black rounded-2xl text-xs transition-all shadow-lg shadow-[#d11149]/20 flex items-center justify-center gap-1.5">
                                <span class="material-symbols-outlined text-[16px]">add_task</span> Crear Servicio
                            </a>
                        </div>
                    </div>
                `;
                document.body.appendChild(modal);
            }
        }
    } else {
        if (weeklyView) weeklyView.classList.remove('hidden');
        if (monthlyMain) monthlyMain.classList.remove('hidden');
        if (existingBanner) existingBanner.remove();
        if (existingModal) existingModal.remove();
    }
}

window.dismissEmptyServicesNotice = function() {
    sessionStorage.setItem('agendatina_dismiss_empty_services_notice', 'true');
    const modal = document.getElementById('noServicesWarningModal');
    if (modal) modal.remove();
};

function populateCalendarViewFilter() {
    const titleContainer = document.getElementById('mainCalendarHeader') || 
                           document.getElementById('mainCalendarTitle')?.closest('.flex') || 
                           document.querySelector('#calMonthlyBox');
    if (!titleContainer) return;

    let filterContainer = document.getElementById('calendarViewFilterContainer');
    if (!filterContainer) {
        filterContainer = document.createElement('div');
        filterContainer.id = 'calendarViewFilterContainer';
        // Diseño moderno: barra estética estilizada tipo pastillas/segmentos
        filterContainer.className = 'mb-6 p-2 bg-slate-100/90 dark:bg-slate-800/80 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3';
        
        // Elemento select oculto para preservar retrocompatibilidad con scripts existentes
        const hiddenSelect = document.createElement('select');
        hiddenSelect.id = 'calendarViewFilter';
        hiddenSelect.className = 'hidden';
        filterContainer.appendChild(hiddenSelect);

        // Contenedor visual de píldoras / pestañas modernas
        const pillsWrapper = document.createElement('div');
        pillsWrapper.id = 'calendarViewFilterPills';
        pillsWrapper.className = 'flex items-center gap-1.5 overflow-x-auto w-full pb-1 sm:pb-0 custom-scrollbar';
        filterContainer.appendChild(pillsWrapper);
        
        if (titleContainer && titleContainer.parentElement) {
            titleContainer.parentElement.insertBefore(filterContainer, titleContainer.nextSibling);
        }
    }

    const select = document.getElementById('calendarViewFilter');
    const pillsWrapper = document.getElementById('calendarViewFilterPills');

    const isClientMonthlyView = !isAdmin || isPreviewMode;
    if (window.currentUserIsProfOnlyOwn || isClientMonthlyView) {
        if (filterContainer) filterContainer.style.setProperty('display', 'none', 'important');
        return;
    }
    if (filterContainer) filterContainer.style.removeProperty('display');

    const uniqueProfs = getUniqueProfessionals();
    const profDisplayMap = window.formatProfDisplayNames(uniqueProfs);
    
    if (uniqueProfs.length <= 1 && (!isAdmin || isPreviewMode)) {
        filterContainer.style.display = 'none';
        return;
    } else if (uniqueProfs.length === 0) {
        filterContainer.style.display = 'none';
        return;
    } else {
        filterContainer.style.display = 'flex';
    }
    
    if (select) select.innerHTML = '';

    const effectiveIsAdmin = isAdmin && !isPreviewMode;
    const items = [];

    if (effectiveIsAdmin) {
        items.push({ id: '', label: 'General (Todos)', icon: 'groups' });
        items.push({ id: 'columnas', label: 'Columnas', icon: 'view_column' });
    } else {
        items.push({ id: '', label: 'Todos los profesionales', icon: 'groups' });
    }

    uniqueProfs.forEach(prof => {
        items.push({
            id: prof,
            label: profDisplayMap[prof] || prof,
            icon: 'person'
        });
    });

    // Rellenar select oculto
    if (select) {
        items.forEach(it => {
            const isSel = (it.id === globalSelectedProfessional) ? 'selected' : '';
            select.innerHTML += `<option value="${escapeHtml(it.id)}" ${isSel}>${escapeHtml(it.label)}</option>`;
        });
    }

    // Renderizar botones de píldora elegantes
    if (pillsWrapper) {
        pillsWrapper.innerHTML = '';
        items.forEach(it => {
            const isActive = (it.id === (globalSelectedProfessional || ''));
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = isActive
                ? 'px-3.5 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 text-primary dark:text-white shadow-xs border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 shrink-0 transition-all cursor-pointer'
                : 'px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-slate-700/60 flex items-center gap-1.5 shrink-0 transition-all cursor-pointer';

            btn.innerHTML = `<span class="material-symbols-outlined text-[16px]">${it.icon}</span><span>${escapeHtml(it.label)}</span>`;
            
            btn.onclick = () => {
                const val = it.id;
                globalSelectedProfessional = val;
                if (select) select.value = val;

                if (!val || val === '' || val === 'columnas') {
                    const bForm = document.getElementById('bookingForm');
                    if (bForm) bForm.reset();
                    const horaInput = document.getElementById('horaSeleccionada');
                    if (horaInput) horaInput.value = '';
                    cal_selectedTime = null;
                    document.querySelectorAll('.time-slot').forEach(el => el.classList.remove('selected'));
                    const pSelect = document.getElementById('profesionalSelect');
                    if (pSelect) pSelect.value = 'Cualquiera';
                    if (typeof updateSelectedServicePriceDisplay === 'function') {
                        updateSelectedServicePriceDisplay();
                    }
                } else {
                    const profSelect = document.getElementById('profesionalSelect');
                    if (profSelect) {
                        const optExists = Array.from(profSelect.options).some(opt => opt.value === val);
                        profSelect.value = optExists ? val : 'Cualquiera (Sin preferencia)';
                    }
                }

                updateServiceDropdown();
                updateProfServicesDisplay();
                cal_fetchBookedTimes();
                if (cal_selectedDate) {
                    if (effectiveIsAdmin) {
                        renderAdminDayView(toYYYYMMDD(cal_selectedDate));
                        if (typeof renderAdminWeeklyGrid === 'function' && document.getElementById('adminWeeklyGrid')) {
                            renderAdminWeeklyGrid();
                        }
                    } else {
                        cal_renderTimeSlots();
                    }
                }
                populateCalendarViewFilter();
            };

            pillsWrapper.appendChild(btn);
        });
    }
}

function populateServiceSelect() {
    updateServiceDropdown();

    const select = document.getElementById('serviceSelect');
    const urlParams = new URLSearchParams(window.location.search);
    const servicioUrl = urlParams.get('servicio');
    if (servicioUrl && select) {
        const optExists = Array.from(select.options).some(opt => opt.value === servicioUrl);
        if (optExists) {
            select.value = servicioUrl;
            select.dispatchEvent(new Event('change'));
        }
    }
    updateProfServicesDisplay();
}

function syncCustomServiceTrigger() {
    const serviceSelect = document.getElementById('serviceSelect');
    const labelEl = document.getElementById('customServiceTriggerLabel');
    const menuEl = document.getElementById('customServiceMenu');
    if (!serviceSelect || !labelEl) return;

    const val = (serviceSelect.value || '').trim();
    if (val) {
        labelEl.textContent = val;
        labelEl.className = 'block w-full whitespace-normal break-words leading-snug text-slate-800 dark:text-slate-100 font-bold';
    } else {
        labelEl.textContent = '¿Qué servicio deseás?';
        labelEl.className = 'block w-full whitespace-normal break-words leading-snug text-slate-400 font-semibold';
    }

    if (menuEl) {
        menuEl.querySelectorAll('[data-service-value]').forEach(btn => {
            const isMatch = btn.getAttribute('data-service-value') === val;
            btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
            btn.classList.toggle('bg-primary/5', isMatch);
            btn.classList.toggle('dark:bg-primary/15', isMatch);
            const checkIcon = btn.querySelector('.custom-svc-check');
            if (checkIcon) checkIcon.classList.toggle('hidden', !isMatch);
        });
    }
}

function renderCustomServiceDropdown(uniqueServicesList) {
    const serviceSelect = document.getElementById('serviceSelect');
    const triggerEl = document.getElementById('customServiceTrigger');
    const menuEl = document.getElementById('customServiceMenu');
    const arrowEl = document.getElementById('customServiceTriggerArrow');
    if (!serviceSelect || !triggerEl || !menuEl) return;

    const closeMenu = () => {
        menuEl.classList.add('hidden');
        triggerEl.setAttribute('aria-expanded', 'false');
        if (arrowEl) arrowEl.classList.remove('rotate-180');
    };

    if (triggerEl.dataset.bound !== '1') {
        triggerEl.dataset.bound = '1';
        triggerEl.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const isOpen = !menuEl.classList.contains('hidden');
            if (isOpen) {
                closeMenu();
            } else {
                menuEl.classList.remove('hidden');
                triggerEl.setAttribute('aria-expanded', 'true');
                if (arrowEl) arrowEl.classList.add('rotate-180');
            }
        });

        document.addEventListener('click', (e) => {
            const dropdownWrap = document.getElementById('customServiceDropdown');
            if (dropdownWrap && !dropdownWrap.contains(e.target)) {
                closeMenu();
            }
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') closeMenu();
        });
    }

    menuEl.innerHTML = '';
    if (!Array.isArray(uniqueServicesList) || uniqueServicesList.length === 0) {
        menuEl.innerHTML = '<div class="px-4 py-3 text-xs font-semibold text-slate-400 text-center">No hay servicios disponibles</div>';
        return;
    }

    const currentVal = (serviceSelect.value || '').trim();
    uniqueServicesList.forEach(svc => {
        const svcName = String(svc.nombre || '').trim();
        const isSelected = currentVal === svcName;
        const rawColor = String(svc.color || '').trim();
        const dotColor = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(rawColor) ? rawColor : 'var(--color-primario, #D11149)';
        const dur = parseInt(svc.duracion || svc.duracion_minutos || 0, 10) || 0;
        const p = parseFloat(svc.precio || 0);
        const priceLabel = p > 0 ? `$${p.toLocaleString('es-AR')}` : 'Gratis';

        let metaParts = [];
        if (dur > 0) metaParts.push(typeof formatDuracionText === 'function' ? formatDuracionText(dur) : `${dur} min`);
        metaParts.push(priceLabel);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('role', 'option');
        btn.setAttribute('data-service-value', svcName);
        btn.setAttribute('aria-selected', isSelected ? 'true' : 'false');
        btn.className = `w-full px-3.5 py-3 flex items-start justify-between gap-2.5 text-left transition-colors cursor-pointer ${isSelected ? 'bg-primary/5 dark:bg-primary/15' : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'}`;

        const safeName = typeof escapeHtml === 'function' ? escapeHtml(svcName) : svcName;
        btn.innerHTML = `
            <span class="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0" style="background-color: ${dotColor};"></span>
            <span class="min-w-0 flex-1 block">
                <span class="block text-sm font-bold text-slate-800 dark:text-slate-100 whitespace-normal break-words leading-snug">${safeName}</span>
                <span class="mt-0.5 flex items-center gap-2 flex-wrap text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    ${metaParts.map(m => `<span>${m}</span>`).join('<span class="text-slate-300 dark:text-slate-600">•</span>')}
                </span>
            </span>
            <span class="custom-svc-check material-symbols-outlined text-primary text-[18px] shrink-0 mt-0.5 ${isSelected ? '' : 'hidden'}">check</span>
        `;

        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            serviceSelect.value = svcName;
            closeMenu();
            syncCustomServiceTrigger();
            serviceSelect.dispatchEvent(new Event('change', { bubbles: true }));
        });

        menuEl.appendChild(btn);
    });
}

function updateServiceDropdown() {
    const serviceSelect = document.getElementById('serviceSelect');
    if (!serviceSelect) return;
    
    const currentSelectedService = serviceSelect.value;
    serviceSelect.innerHTML = '<option value="" disabled selected>¿Qué servicio deseas?</option>';
    
    const prof = globalSelectedProfessional;
    let availableServices = services.filter(s => s.tipo_servicio !== 'alumnos' && !(s.tipo_servicio === undefined && (parseInt(s.cupo_maximo) > 1 || parseInt(s.capacidad) > 1)));
    
    if (prof && prof !== 'columnas' && prof !== 'Cualquiera (Sin preferencia)' && prof !== 'Cualquiera') {
        availableServices = availableServices.filter(s => s.profesional === prof);
    }
    
    const uniqueNames = new Set();
    const uniqueServicesList = [];
    availableServices.forEach(service => {
        if (!uniqueNames.has(service.nombre)) {
            uniqueNames.add(service.nombre);
            uniqueServicesList.push(service);
            const isSelected = currentSelectedService === service.nombre ? 'selected' : '';
            const safeOpt = typeof escapeHtml === 'function' ? escapeHtml(service.nombre) : service.nombre;
            serviceSelect.innerHTML += `<option value="${safeOpt}" ${isSelected}>${safeOpt}</option>`;
        }
    });
    
    if (currentSelectedService && !uniqueNames.has(currentSelectedService)) {
        serviceSelect.value = '';
    }

    renderCustomServiceDropdown(uniqueServicesList);
    syncCustomServiceTrigger();
    updateSelectedServicePriceDisplay();
}

function updateSelectedServicePriceDisplay() {
    const serviceSelect = document.getElementById('serviceSelect');
    const priceVal = document.getElementById('servicePriceValue');
    const priceBadge = document.getElementById('servicePriceBadge');
    if (!priceVal) return;

    const sName = serviceSelect?.value;
    if (!sName) {
        priceVal.textContent = '-';
        if (priceBadge) priceBadge.classList.add('hidden');
        return;
    }

    const profSelect = document.getElementById('profesionalSelect');
    const chosenProf = (profSelect && profSelect.value && profSelect.value !== 'Cualquiera' && !profSelect.value.includes('Sin preferencia'))
        ? profSelect.value
        : (globalSelectedProfessional && globalSelectedProfessional !== 'columnas' && globalSelectedProfessional !== 'Cualquiera' && !globalSelectedProfessional.includes('Sin preferencia') ? globalSelectedProfessional : null);

    let match = null;
    if (chosenProf) {
        match = services.find(s => s.nombre === sName && s.profesional === chosenProf);
    }
    if (!match) {
        match = services.find(s => s.nombre === sName);
    }

    if (!match) {
        priceVal.textContent = '-';
        if (priceBadge) priceBadge.classList.add('hidden');
        return;
    }

    const p = parseFloat(match.precio || 0);
    const sena = parseFloat(match.precio_sena || 0);

    let pkgs = [];
    try {
        pkgs = typeof match.precios_paquetes_json === 'string' ? JSON.parse(match.precios_paquetes_json || '[]') : (match.precios_paquetes_json || []);
    } catch(e) {}
    const tienePaquetes = Array.isArray(pkgs) && pkgs.length > 0;

    if (p > 0) {
        priceVal.textContent = `$${p.toLocaleString('es-AR')}`;
    } else if (tienePaquetes) {
        priceVal.textContent = 'Tarifas por Pases';
    } else {
        priceVal.textContent = 'Gratis';
    }

    if (priceBadge) {
        if (sena > 0) {
            priceBadge.textContent = `Seña: $${sena.toLocaleString('es-AR')}`;
            priceBadge.classList.remove('hidden');
        } else {
            priceBadge.classList.add('hidden');
        }
    }
}

function updateProfServicesDisplay() {
    const mainTitle = document.getElementById('mainCalendarTitle');
    const mainSubtitle = document.getElementById('mainCalendarSubtitle');
    if (!mainTitle || !mainSubtitle) return;
    
    const prof = globalSelectedProfessional;
    const selectedSvc = (document.getElementById('serviceSelect')?.value || '').trim();

    if (prof && prof !== 'columnas' && prof !== 'Cualquiera (Sin preferencia)' && prof !== 'Cualquiera') {
        const safeProf = typeof escapeHtml === 'function' ? escapeHtml(prof) : prof;
        mainTitle.innerHTML = `<span class="text-primary flex items-center justify-center gap-2"><span class="material-symbols-outlined text-[32px]">person</span> ${safeProf}</span>`;
    } else {
        mainTitle.textContent = "Reserva tu cita";
    }

    if (selectedSvc) {
        const safeSvc = typeof escapeHtml === 'function' ? escapeHtml(selectedSvc) : selectedSvc;
        mainSubtitle.innerHTML = `<span class="inline-flex items-center justify-center flex-wrap gap-1.5 px-3 py-1 mt-1 rounded-full bg-slate-100/90 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 max-w-full"><span class="text-[10px] font-black uppercase tracking-wider text-slate-400">Servicio:</span><span class="text-slate-900 dark:text-white break-words">${safeSvc}</span></span>`;
    } else {
        mainSubtitle.textContent = "Seleccioná el día que mejor te quede.";
    }
}

function populateProfessionalSelect() {
    const sel = document.getElementById('serviceProfessional');
    if (!sel) return;
    const slugVal = (typeof negocioSlug !== 'undefined' && negocioSlug) ? negocioSlug : '';
    const queryParam = slugVal ? `?n=${encodeURIComponent(slugVal)}` : '';
    fetch('backend/gestionar_profesionales.php' + queryParam)
        .then(r => r.json())
        .then(res => {
            const list = (res && (res.data || res.profesionales)) || [];
            if (Array.isArray(list)) {
                const currentVal = sel.value;
                let html = '<option value="">Cualquiera (Sin preferencia)</option>';
                list.forEach(p => {
                    const name = (p.nombre_completo || p.email || 'Profesional').trim();
                    if (name) {
                        html += `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`;
                    }
                });
                sel.innerHTML = html;
                if (currentVal) sel.value = currentVal;
            }
        })
        .catch(() => {});
}

// =========================================================================
// HORARIOS PROPIOS POR SERVICIO EN MODAL DEL CALENDARIO (Mensual y Semanal)
// =========================================================================
const CAL_SVC_DAYS_ORDER = [
    { key: '1', label: 'Lunes' },
    { key: '2', label: 'Martes' },
    { key: '3', label: 'Miércoles' },
    { key: '4', label: 'Jueves' },
    { key: '5', label: 'Viernes' },
    { key: '6', label: 'Sábado' },
    { key: '0', label: 'Domingo' }
];
let calSvcHorariosState = {};
let calPendingBizDayToOpen = null;

function calGetDefaultSvcHorariosState() {
    const st = {};
    CAL_SVC_DAYS_ORDER.forEach(d => { st[d.key] = { activo: false, tramos: [] }; });
    return st;
}

function calGetSvcDurationMins() {
    const h = parseInt(document.getElementById('serviceDurationH')?.value || 0, 10) || 0;
    const m = parseInt(document.getElementById('serviceDurationM')?.value || 0, 10) || 0;
    const total = (h * 60) + m;
    return total > 0 ? total : 45;
}

function calCalcEndTimeFromDuration(startStr) {
    const dur = calGetSvcDurationMins();
    const parts = (startStr || '09:00').split(':').map(Number);
    const sh = isNaN(parts[0]) ? 9 : parts[0];
    const sm = isNaN(parts[1]) ? 0 : parts[1];
    const endMins = Math.min(23 * 60 + 55, (sh * 60 + sm) + dur);
    return `${String(Math.floor(endMins / 60)).padStart(2, '0')}:${String(endMins % 60).padStart(2, '0')}`;
}

function calGetBusinessDayBounds(dayKey) {
    const cfg = window.businessWebConfig || {};
    const numKey = String(dayKey);
    const dayShorts = { '0': 'dom', '1': 'lun', '2': 'mar', '3': 'mie', '4': 'jue', '5': 'vie', '6': 'sab' };
    const dayFull = { '0': 'domingo', '1': 'lunes', '2': 'martes', '3': 'miercoles', '4': 'jueves', '5': 'viernes', '6': 'sabado' };

    if (cfg.horarios_detallados_json) {
        try {
            const hDet = typeof cfg.horarios_detallados_json === 'string'
                ? JSON.parse(cfg.horarios_detallados_json)
                : cfg.horarios_detallados_json;
            if (hDet && typeof hDet === 'object' && Object.keys(hDet).length > 0) {
                const dInfo = hDet[numKey] !== undefined ? hDet[numKey]
                    : (hDet[dayShorts[numKey]] !== undefined ? hDet[dayShorts[numKey]] : hDet[dayFull[numKey]]);
                if (dInfo !== undefined) {
                    if (dInfo.activo === false) return { isOpen: false, tramos: [] };
                    if (Array.isArray(dInfo.tramos) && dInfo.tramos.length > 0) {
                        return { isOpen: true, tramos: dInfo.tramos.map(t => ({ inicio: (t.inicio || '09:00').substring(0, 5), fin: (t.fin || '18:00').substring(0, 5) })) };
                    }
                }
            }
        } catch (e) {}
    }

    const diasRaw = (cfg.dias_trabajo !== undefined && cfg.dias_trabajo !== null && cfg.dias_trabajo !== '') ? String(cfg.dias_trabajo) : '1,2,3,4,5,6';
    const workingDays = diasRaw.split(',').map(v => v.trim());
    if (!workingDays.includes(numKey)) {
        return { isOpen: false, tramos: [] };
    }
    const hOpen = (cfg.hora_apertura && cfg.hora_apertura !== '00:00:00') ? String(cfg.hora_apertura).substring(0, 5) : '09:00';
    const hClose = (cfg.hora_cierre && cfg.hora_cierre !== '00:00:00') ? String(cfg.hora_cierre).substring(0, 5) : '18:00';
    return { isOpen: true, tramos: [{ inicio: hOpen, fin: hClose }] };
}

function calIsTramoWithinBusinessBounds(dayKey, ini, fin) {
    const bounds = calGetBusinessDayBounds(dayKey);
    if (!bounds.isOpen || !bounds.tramos.length) return { ok: false, bounds };
    const ok = bounds.tramos.some(t => ini >= t.inicio && fin <= t.fin);
    return { ok, bounds };
}

window.calOpenBizDayModal = function(dayKey) {
    const dayObj = CAL_SVC_DAYS_ORDER.find(d => d.key === String(dayKey));
    const dayLabel = dayObj ? dayObj.label : 'ese día';
    calPendingBizDayToOpen = String(dayKey);
    const titleEl = document.getElementById('calOpenBizDayModalTitle');
    const textEl = document.getElementById('calOpenBizDayModalText');
    const btn = document.getElementById('calBtnConfirmOpenBizDay');
    if (titleEl) titleEl.textContent = `Tu negocio está cerrado los ${dayLabel}`;
    if (textEl) textEl.innerHTML = `Si cargás un horario los <strong>${dayLabel}</strong> sin abrir el negocio ese día, no se mostrará en el calendario.<br><br>¿Deseás habilitar también los <strong>${dayLabel}</strong> en los Ajustes de tu negocio?`;
    if (btn) { btn.disabled = false; btn.textContent = `Sí, abrir ${dayLabel}`; }
    document.getElementById('calOpenBizDayConfirmModal')?.classList.remove('hidden');
};

window.calCloseOpenBizDayModal = function() {
    calPendingBizDayToOpen = null;
    document.getElementById('calOpenBizDayConfirmModal')?.classList.add('hidden');
};

window.calConfirmOpenBizDay = function() {
    if (calPendingBizDayToOpen === null) return;
    const dayKey = calPendingBizDayToOpen;
    const btn = document.getElementById('calBtnConfirmOpenBizDay');
    if (btn) { btn.disabled = true; btn.textContent = 'Actualizando...'; }

    const fd = new FormData();
    fd.append('action', 'abrir_dia_negocio');
    fd.append('dia', dayKey);

    fetch('backend/guardar_web.php', { method: 'POST', body: fd })
        .then(r => r.json())
        .then(d => {
            if (d && d.success) {
                window.businessWebConfig = Object.assign({}, window.businessWebConfig || {}, {
                    dias_trabajo: d.dias_trabajo,
                    horarios_detallados_json: d.horarios_detallados_json,
                    hora_apertura: d.hora_apertura,
                    hora_cierre: d.hora_cierre
                });
                window.calCloseOpenBizDayModal();
                if (!calSvcHorariosState[dayKey]) calSvcHorariosState[dayKey] = { activo: true, tramos: [] };
                calSvcHorariosState[dayKey].activo = true;
                const defIni = d.hora_apertura || '09:00';
                if (calSvcHorariosState[dayKey].tramos.length === 0) {
                    calSvcHorariosState[dayKey].tramos.push({ inicio: defIni, fin: calCalcEndTimeFromDuration(defIni) });
                }
                calRenderSvcHorariosDays();
                if (typeof showToast === 'function') showToast('¡Listo! Se habilitó el día en Ajustes de tu negocio y ya podés configurar sus horarios.', 'success');
            } else {
                if (btn) { btn.disabled = false; btn.textContent = 'Sí, abrir día'; }
                if (typeof showToast === 'function') showToast((d && d.error) || 'No se pudo habilitar el día en Ajustes.', 'error');
            }
        })
        .catch(() => {
            if (btn) { btn.disabled = false; btn.textContent = 'Sí, abrir día'; }
            if (typeof showToast === 'function') showToast('Error de conexión al actualizar Ajustes.', 'error');
        });
};

window.calToggleSvcHorariosSection = function(enabled) {
    const body = document.getElementById('calSvcHorariosBody');
    if (!body) return;
    if (enabled) {
        body.classList.remove('hidden');
        calRenderSvcHorariosDays();
    } else {
        body.classList.add('hidden');
        const inp = document.getElementById('calSvcHorariosJson');
        if (inp) inp.value = '';
    }
};

window.calOnSvcDurationChange = function() {
    const toggle = document.getElementById('calSvcHorariosToggle');
    if (!toggle || !toggle.checked) return;
    CAL_SVC_DAYS_ORDER.forEach(d => {
        const dayObj = calSvcHorariosState[d.key];
        if (dayObj && dayObj.activo && Array.isArray(dayObj.tramos)) {
            dayObj.tramos.forEach(t => {
                if (t.inicio) t.fin = calCalcEndTimeFromDuration(t.inicio);
            });
        }
    });
    calRenderSvcHorariosDays();
};

function calLoadSvcHorarios(rawJson) {
    calSvcHorariosState = calGetDefaultSvcHorariosState();
    let hasAny = false;
    try {
        const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson || 'null') : rawJson;
        if (parsed && typeof parsed === 'object') {
            CAL_SVC_DAYS_ORDER.forEach(d => {
                const item = parsed[d.key];
                if (item && item.activo && Array.isArray(item.tramos) && item.tramos.length > 0) {
                    calSvcHorariosState[d.key] = {
                        activo: true,
                        tramos: item.tramos.map(t => ({ inicio: (t.inicio || '09:00').substring(0, 5), fin: (t.fin || '10:00').substring(0, 5) }))
                    };
                    hasAny = true;
                }
            });
        }
    } catch (e) {}

    const toggle = document.getElementById('calSvcHorariosToggle');
    if (toggle) toggle.checked = hasAny;
    const body = document.getElementById('calSvcHorariosBody');
    if (body) {
        if (hasAny) body.classList.remove('hidden');
        else body.classList.add('hidden');
    }
    calRenderSvcHorariosDays();
    calCollectSvcHorarios();
}

window.calToggleSvcHorarioDay = function(dayKey, isActive) {
    const bizBounds = calGetBusinessDayBounds(dayKey);
    if (isActive && !bizBounds.isOpen) {
        calRenderSvcHorariosDays();
        window.calOpenBizDayModal(dayKey);
        return;
    }
    if (!calSvcHorariosState[dayKey]) calSvcHorariosState[dayKey] = { activo: false, tramos: [] };
    calSvcHorariosState[dayKey].activo = isActive;
    if (isActive && calSvcHorariosState[dayKey].tramos.length === 0) {
        const defIni = (bizBounds.tramos[0] && bizBounds.tramos[0].inicio) ? bizBounds.tramos[0].inicio : '09:00';
        calSvcHorariosState[dayKey].tramos.push({ inicio: defIni, fin: calCalcEndTimeFromDuration(defIni) });
    }
    calRenderSvcHorariosDays();
};

window.calAddSvcHorarioTramo = function(dayKey) {
    const bizBounds = calGetBusinessDayBounds(dayKey);
    if (!bizBounds.isOpen) {
        window.calOpenBizDayModal(dayKey);
        return;
    }
    if (!calSvcHorariosState[dayKey]) calSvcHorariosState[dayKey] = { activo: true, tramos: [] };
    calSvcHorariosState[dayKey].activo = true;
    const last = calSvcHorariosState[dayKey].tramos[calSvcHorariosState[dayKey].tramos.length - 1];
    const defIni = (bizBounds.tramos[0] && bizBounds.tramos[0].inicio) ? bizBounds.tramos[0].inicio : '09:00';
    const maxFin = bizBounds.tramos[bizBounds.tramos.length - 1]?.fin || '22:00';
    let nextStart = defIni;
    if (last && last.fin && last.fin < maxFin) nextStart = last.fin;
    const nextFin = calCalcEndTimeFromDuration(nextStart);
    const finalStart = (nextFin <= maxFin) ? nextStart : defIni;
    calSvcHorariosState[dayKey].tramos.push({ inicio: finalStart, fin: calCalcEndTimeFromDuration(finalStart) });
    calRenderSvcHorariosDays();
};

window.calRemoveSvcHorarioTramo = function(dayKey, idx) {
    if (!calSvcHorariosState[dayKey]) return;
    calSvcHorariosState[dayKey].tramos.splice(idx, 1);
    if (calSvcHorariosState[dayKey].tramos.length === 0) calSvcHorariosState[dayKey].activo = false;
    calRenderSvcHorariosDays();
};

window.calUpdateSvcHorarioTramo = function(dayKey, idx, field, val, inputEl = null) {
    if (!calSvcHorariosState[dayKey] || !calSvcHorariosState[dayKey].tramos[idx]) return;
    if (!/^\d{2}:\d{2}$/.test(val || '')) return;
    const dur = calGetSvcDurationMins();
    if (field === 'inicio') {
        const autoFin = calCalcEndTimeFromDuration(val);
        const check = calIsTramoWithinBusinessBounds(dayKey, val, autoFin);
        if (!check.ok && check.bounds.tramos.length > 0) {
            const rngStr = check.bounds.tramos.map(t => `${t.inicio} a ${t.fin}`).join(' / ');
            if (typeof showToast === 'function') showToast(`Horario fuera de atención del negocio (${rngStr}). Elegí un horario dentro de tu franja abierta.`, 'error');
            const fallbackIni = check.bounds.tramos[0].inicio;
            const fallbackFin = calCalcEndTimeFromDuration(fallbackIni);
            calSvcHorariosState[dayKey].tramos[idx].inicio = fallbackIni;
            calSvcHorariosState[dayKey].tramos[idx].fin = fallbackFin;
            if (inputEl) inputEl.value = fallbackIni;
            const finInp = inputEl?.parentElement?.querySelector('.cal-svc-tramo-fin');
            if (finInp) finInp.value = fallbackFin;
            return;
        }
        calSvcHorariosState[dayKey].tramos[idx].inicio = val;
        calSvcHorariosState[dayKey].tramos[idx].fin = autoFin;
        const finInp = inputEl?.parentElement?.querySelector('.cal-svc-tramo-fin');
        if (finInp) finInp.value = autoFin;
        else calRenderSvcHorariosDays();
        return;
    }
    if (field === 'fin') {
        const ini = calSvcHorariosState[dayKey].tramos[idx].inicio || '09:00';
        const [sh, sm] = ini.split(':').map(Number);
        const [eh, em] = val.split(':').map(Number);
        const diffMins = (eh * 60 + em) - (sh * 60 + sm);
        if (diffMins <= 0 || diffMins > dur) {
            const autoFin = calCalcEndTimeFromDuration(ini);
            calSvcHorariosState[dayKey].tramos[idx].fin = autoFin;
            if (inputEl) inputEl.value = autoFin;
            if (typeof showToast === 'function') showToast(`La duración del horario no puede superar la del servicio (${dur} min). Se ajustó a ${autoFin}.`, 'error');
            return;
        }
        calSvcHorariosState[dayKey].tramos[idx].fin = val;
    }
};

window.calCopySvcHorarioToWeekdays = function(sourceDayKey) {
    const src = calSvcHorariosState[sourceDayKey];
    if (!src || !src.activo || src.tramos.length === 0) return;
    ['1', '2', '3', '4', '5'].forEach(k => {
        if (!calGetBusinessDayBounds(k).isOpen) return;
        calSvcHorariosState[k] = {
            activo: true,
            tramos: src.tramos.map(t => ({ inicio: t.inicio, fin: t.fin }))
        };
    });
    calRenderSvcHorariosDays();
};

function calGetOtherServicesChipsForDay(dayKey) {
    if (!Array.isArray(services) || services.length === 0) return '';
    const editingId = String(document.getElementById('serviceId')?.value || '').trim();
    const chips = [];
    services.forEach(s => {
        if (!s || !s.horarios_especificos_json) return;
        if (editingId && String(s.id) === editingId) return;
        try {
            const hSpec = typeof s.horarios_especificos_json === 'string'
                ? JSON.parse(s.horarios_especificos_json || 'null')
                : s.horarios_especificos_json;
            const dInfo = hSpec && hSpec[dayKey];
            if (dInfo && dInfo.activo && Array.isArray(dInfo.tramos) && dInfo.tramos.length > 0) {
                const tramosTxt = dInfo.tramos.map(t => `${t.inicio}-${t.fin}`).join(', ');
                const dotColor = s.color || '#6366f1';
                chips.push(`<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700/70 border border-slate-200 dark:border-slate-600 text-[10px] font-bold text-slate-700 dark:text-slate-200"><span class="w-1.5 h-1.5 rounded-full shrink-0" style="background-color:${dotColor}"></span>${escapeHtml(s.nombre)}: ${escapeHtml(tramosTxt)}</span>`);
            }
        } catch (e) {}
    });
    if (chips.length === 0) return '';
    return `<div class="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-700/70 flex flex-wrap items-center gap-1"><span class="text-[9px] font-extrabold uppercase tracking-wider text-slate-400 mr-1">Otros servicios:</span>${chips.join('')}</div>`;
}

function calRenderSvcHorariosDays() {
    const container = document.getElementById('calSvcHorariosDaysList');
    if (!container) return;
    container.innerHTML = CAL_SVC_DAYS_ORDER.map(d => {
        const st = calSvcHorariosState[d.key] || { activo: false, tramos: [] };
        const bizBounds = calGetBusinessDayBounds(d.key);
        const isBizClosed = !bizBounds.isOpen;
        const tramosHtml = (st.activo && !isBizClosed)
            ? st.tramos.map((t, idx) => `
                <div class="flex items-center gap-1.5 flex-wrap">
                    <input type="time" value="${t.inicio}" onchange="window.calUpdateSvcHorarioTramo('${d.key}', ${idx}, 'inicio', this.value, this)" class="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-100">
                    <span class="text-[11px] font-bold text-slate-400">a</span>
                    <input type="time" value="${t.fin}" onchange="window.calUpdateSvcHorarioTramo('${d.key}', ${idx}, 'fin', this.value, this)" class="cal-svc-tramo-fin px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300">
                    <button type="button" onclick="window.calRemoveSvcHorarioTramo('${d.key}', ${idx})" class="text-rose-500 hover:bg-rose-50 p-1 rounded-lg cursor-pointer" title="Quitar horario"><span class="material-symbols-outlined text-[15px]">close</span></button>
                </div>
            `).join('')
            : '';
        const otherChipsHtml = calGetOtherServicesChipsForDay(d.key);

        if (isBizClosed) {
            return `
                <div class="p-2.5 rounded-xl bg-slate-100/80 dark:bg-slate-800/60 border border-dashed border-slate-300 dark:border-slate-700">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                        <label class="flex items-center gap-2 text-xs font-bold text-slate-400 cursor-pointer">
                            <input type="checkbox" disabled class="rounded border-slate-300 text-slate-400">
                            <span>${d.label}</span>
                            <span class="text-[10px] font-extrabold text-rose-500 bg-rose-50 dark:bg-rose-950/40 px-2 py-0.5 rounded-full border border-rose-200 dark:border-rose-800/60">Negocio cerrado este día</span>
                        </label>
                        <button type="button" onclick="window.calOpenBizDayModal('${d.key}')" class="text-[10px] font-extrabold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1 rounded-lg cursor-pointer transition-colors">Abrir día</button>
                    </div>
                    ${otherChipsHtml}
                </div>
            `;
        }

        return `
            <div class="p-2.5 rounded-xl bg-white dark:bg-slate-800/90 border ${st.activo ? 'border-indigo-300 dark:border-indigo-700 shadow-2xs' : 'border-slate-200 dark:border-slate-700'}">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                    <label class="flex items-center gap-2 text-xs font-extrabold text-slate-800 dark:text-slate-100 cursor-pointer">
                        <input type="checkbox" ${st.activo ? 'checked' : ''} onchange="window.calToggleSvcHorarioDay('${d.key}', this.checked)" class="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer">
                        <span>${d.label}</span>
                    </label>
                    ${st.activo ? `
                    <div class="flex items-center gap-1.5">
                        <button type="button" onclick="window.calAddSvcHorarioTramo('${d.key}')" class="text-[10px] font-extrabold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-2 py-1 rounded-lg cursor-pointer">+ Horario</button>
                        <button type="button" onclick="window.calCopySvcHorarioToWeekdays('${d.key}')" class="text-[10px] font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 px-2 py-1 rounded-lg cursor-pointer">Copiar a Lun-Vie</button>
                    </div>
                    ` : '<span class="text-[10px] font-semibold text-slate-400">Sin atención</span>'}
                </div>
                ${st.activo ? `<div class="mt-2 space-y-1.5 pl-5">${tramosHtml}</div>` : ''}
                ${otherChipsHtml}
            </div>
        `;
    }).join('');
}

function calCollectSvcHorarios() {
    const inp = document.getElementById('calSvcHorariosJson');
    const toggle = document.getElementById('calSvcHorariosToggle');
    if (!inp) return;
    if (!toggle || !toggle.checked) {
        inp.value = '';
        return;
    }
    const clean = {};
    let hasActive = false;
    CAL_SVC_DAYS_ORDER.forEach(d => {
        const dayObj = calSvcHorariosState[d.key];
        if (dayObj && dayObj.activo && Array.isArray(dayObj.tramos)) {
            const validTramos = dayObj.tramos.filter(t => t.inicio && t.fin && t.inicio < t.fin);
            if (validTramos.length > 0) {
                clean[d.key] = { activo: true, tramos: validTramos };
                hasActive = true;
            } else {
                clean[d.key] = { activo: false, tramos: [] };
            }
        } else {
            clean[d.key] = { activo: false, tramos: [] };
        }
    });
    inp.value = hasActive ? JSON.stringify(clean) : '';
}

function calIsPremiumBusinessPlan() {
    const rawPlan = String(window.currentBusinessData?.plan || window.businessWebConfig?.plan || '').toLowerCase();
    return rawPlan.includes('premium') || rawPlan.includes('completo') || rawPlan.includes('pro_max');
}

function openServicesModal() {
    const modal = document.getElementById('servicesModal');
    const content = document.getElementById('servicesModalContent');
    if (!modal || !content) return;
    modal.classList.remove('hidden', 'opacity-0');
    setTimeout(() => { content.classList.remove('scale-95'); }, 10);

    const isPremium = calIsPremiumBusinessPlan();
    const destWrap = document.getElementById('calSvcDestinoWrapper');
    const capWrap = document.getElementById('calSvcCapacidadWrapper');
    if (destWrap) destWrap.classList.toggle('hidden', !isPremium);
    if (capWrap) capWrap.classList.toggle('hidden', !isPremium);

    populateProfessionalSelect();
    resetServiceForm();
    renderServicesList();
}

function closeServicesModal() {
    const modal = document.getElementById('servicesModal');
    const content = document.getElementById('servicesModalContent');
    modal.classList.add('opacity-0');
    content.classList.add('scale-95');
    setTimeout(() => { modal.classList.add('hidden'); resetServiceForm(); }, 300);
}

function renderServicesList() {
    const container = document.getElementById('servicesListContainer');
    if (!container) return;
    container.innerHTML = '';
    if (services.length === 0) {
        container.innerHTML = '<div class="p-8 text-center text-slate-400 text-sm border border-dashed border-slate-200 dark:border-slate-700 rounded-2xl">No hay servicios registrados en tu catálogo.</div>';
        return;
    }

    const safeEscape = (str) => {
        if (!str) return '';
        return String(str).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);
    };

    let html = '';
    services.forEach(service => {
        const duracionFmt = formatDuracionText(service.duracion || 45);
        const cuposCount = parseInt(service.cupo_maximo || service.capacidad || 1);
        const isAlumnos = (service.tipo_servicio === 'alumnos' || (!service.tipo_servicio && (parseInt(service.cupo_maximo) > 1 || parseInt(service.capacidad) > 1)));
        const cuposBadge = isAlumnos 
            ? `<span class="bg-purple-100 text-purple-800 text-[11px] font-black px-2.5 py-0.5 rounded-full border border-purple-200 inline-flex items-center gap-1 shadow-2xs"><span class="material-symbols-outlined text-[13px]">school</span> Portal Alumnos (${cuposCount} cupos)</span>`
            : `<span class="bg-blue-50 text-blue-700 text-[11px] font-black px-2.5 py-0.5 rounded-full border border-blue-200 inline-flex items-center gap-1 shadow-2xs"><span class="material-symbols-outlined text-[13px]">calendar_month</span> Calendario Turnos</span>`;

        let paquetesBadges = '';
        let pkgs = [];
        try {
            pkgs = typeof service.precios_paquetes_json === 'string' ? JSON.parse(service.precios_paquetes_json || '[]') : (service.precios_paquetes_json || []);
            if (Array.isArray(pkgs) && pkgs.length > 0) {
                paquetesBadges = '<div class="flex flex-wrap items-center gap-1.5 mt-2">' + pkgs.map(p => 
                    `<span class="bg-purple-50 dark:bg-purple-900/30 text-purple-800 dark:text-purple-300 text-[10px] font-extrabold px-2.5 py-1 rounded-full border border-purple-200/80 dark:border-purple-800/50 inline-flex items-center gap-1"><span class="material-symbols-outlined text-[13px]">inventory_2</span> ${p.etiqueta ? safeEscape(p.etiqueta) + ' (' + p.cupos + ' cl.)' : p.cupos + ' clases'} x $${parseFloat(p.precio).toLocaleString('es-AR')}</span>`
                ).join('') + '</div>';
            }
        } catch(e) {}

        const tienePases = Array.isArray(pkgs) && pkgs.length > 0;
        const numPrecio = parseFloat(service.precio || 0);

        let precioBadgeHtml = '';
        if (numPrecio > 0) {
            precioBadgeHtml = `<span class="font-bold text-emerald-700 dark:text-emerald-400">💲 $${numPrecio.toLocaleString('es-AR')}</span>`;
        } else if (tienePases) {
            precioBadgeHtml = `<span class="font-extrabold text-orange-700 bg-orange-100/90 border border-orange-200 px-2 py-0.5 rounded-md text-[11px] inline-flex items-center gap-1 shadow-2xs"><span class="material-symbols-outlined text-[13px]">inventory_2</span> Tarifas por Pases</span>`;
        } else {
            precioBadgeHtml = `<span class="font-bold text-slate-500">Gratis / Sin costo</span>`;
        }

        const iconToUse = service.icono || 'local_florist';
        const img = service.imagen1;
        const iconBox = img 
            ? `<img src="${img}" class="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0 shadow-xs">` 
            : `<div class="w-12 h-12 rounded-xl bg-purple-50 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0 border border-purple-200 dark:border-purple-800/50 shadow-xs"><span class="material-symbols-outlined text-[24px]">${iconToUse}</span></div>`;

        html += `
            <div class="p-4 bg-slate-50 dark:bg-slate-700/50 border border-slate-200 dark:border-slate-600/80 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-slate-300 dark:hover:border-slate-500 transition-all">
                <div class="flex items-center gap-3">
                    ${iconBox}
                    <div>
                        <div class="flex items-center gap-2 mb-1">
                            <h4 class="font-bold text-slate-900 dark:text-slate-100 text-sm sm:text-base">${safeEscape(service.nombre)}</h4>
                            ${cuposBadge}
                        </div>
                        <p class="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5 flex flex-wrap items-center gap-2">
                            <span>⏱️ ${duracionFmt}</span>
                            ${precioBadgeHtml}
                            <span>👨‍⚕️ ${safeEscape(service.profesional || 'Cualquiera')}</span>
                        </p>
                        ${paquetesBadges}
                    </div>
                </div>
                <div class="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                    <button type="button" onclick="editService('${service.id}')" class="p-2 rounded-xl bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-primary border border-slate-200 dark:border-slate-700 hover:border-primary transition-colors cursor-pointer shadow-2xs" title="Editar Servicio">
                        <span class="material-symbols-outlined text-[18px]">edit</span>
                    </button>
                    <button type="button" onclick="deleteService('${service.id}')" style="background-color: #ffffff !important;" class="p-2 rounded-xl bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-red-600 border border-slate-200 dark:border-slate-700 hover:border-red-300 transition-colors cursor-pointer shadow-2xs" title="Eliminar Servicio">
                        <span class="material-symbols-outlined text-[18px]">delete</span>
                    </button>
                </div>
            </div>
        `;
    });
    container.innerHTML = html;
}

function copyProfLink(e, relativePath) {
    e.preventDefault();
    e.stopPropagation();
    const pathParts = window.location.pathname.split('/');
    pathParts.pop(); 
    const baseUrl = window.location.origin + pathParts.join('/');
    const fullUrl = `${baseUrl}/${relativePath}`;
    
    navigator.clipboard.writeText(fullUrl).then(() => {
        showToast('¡Enlace de agenda copiado al portapapeles!', 'success');
    }).catch(() => prompt('Copia manualmente este enlace:', fullUrl));
}

function getProfessionalAgendaLinkByName(profName) {
    if (!profName || profName === 'Cualquiera (Sin preferencia)') return '';
    const prof = (profName || '').trim();
    const service = (services || []).find(s => (s.profesional || '').trim() === prof && s.enlace_agenda);
    return service ? service.enlace_agenda : '';
}

function buildProfessionalLinkButton(profName) {
    const rel = getProfessionalAgendaLinkByName(profName);
    if (!rel) return '';
    return `<button type="button" onclick="copyProfLink(event, '${rel}')" class="ml-1 text-emerald-600 hover:text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-md transition-colors inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide" title="Copiar enlace de agenda"><span class="material-symbols-outlined text-[12px]">link</span> Enlace Prof.</button>`;
}

window.copyMyLink = function() {
    const doCopyLink = (rutaVal) => {
        if (!rutaVal) {
            if (typeof showToast === 'function') showToast('No se encontró la ruta pública del negocio.', 'error');
            return;
        }
        const pathParts = window.location.pathname.split('/');
        pathParts.pop();
        const basePath = pathParts.join('/');
        const link = window.location.origin + (basePath ? basePath : '') + '/' + rutaVal;

        const onCopiedSuccess = () => {
            if (typeof showToast === 'function') {
                showToast('¡Enlace copiado al portapapeles! (' + link + ')', 'success');
            }
            const shareBtns = document.querySelectorAll('button[onclick="copyMyLink()"]');
            shareBtns.forEach(btn => {
                if (!btn.dataset.origHtml) btn.dataset.origHtml = btn.innerHTML;
                btn.innerHTML = '<span class="material-symbols-outlined text-[20px] text-emerald-600">check_circle</span> <span class="text-emerald-600 font-extrabold">¡Copiado!</span>';
                setTimeout(() => {
                    if (btn.dataset.origHtml) btn.innerHTML = btn.dataset.origHtml;
                }, 2800);
            });
        };

        const fallbackCopy = () => {
            try {
                const ta = document.createElement('textarea');
                ta.value = link;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.focus();
                ta.select();
                const ok = document.execCommand('copy');
                document.body.removeChild(ta);
                if (ok) {
                    onCopiedSuccess();
                } else {
                    prompt('Copia tu enlace manualmente:', link);
                }
            } catch (err) {
                prompt('Copia tu enlace manualmente:', link);
            }
        };

        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(link).then(onCopiedSuccess).catch(fallbackCopy);
        } else {
            fallbackCopy();
        }
    };

    let ruta = '';
    if (window.businessWebConfig && window.businessWebConfig.ruta) {
        ruta = window.businessWebConfig.ruta;
    } else if (window.currentBusinessData && window.currentBusinessData.ruta) {
        ruta = window.currentBusinessData.ruta;
    } else if (window.currentWebData && window.currentWebData.ruta) {
        ruta = window.currentWebData.ruta;
    } else if (typeof negocioSlug !== 'undefined' && negocioSlug) {
        ruta = negocioSlug;
    }

    if (ruta) {
        doCopyLink(ruta);
    } else {
        fetch('backend/guardar_web.php')
            .then(r => r.json())
            .then(d => {
                if (d && d.ruta) {
                    window.businessWebConfig = Object.assign(window.businessWebConfig || {}, d);
                    doCopyLink(d.ruta);
                } else {
                    return fetch('backend/perfil.php').then(r2 => r2.json()).then(p => {
                        doCopyLink(p && p.business ? p.business.ruta : '');
                    });
                }
            })
            .catch(() => doCopyLink(''));
    }
};

function regenerarEnlacesProf() {
    showConfirm('Regenerar Enlaces', '¿Seguro que deseas regenerar todos los enlaces de las agendas? \n\nTodos los enlaces enviados previamente dejarán de funcionar.', 'Regenerar', 'bg-red-500 hover:bg-red-600', () => {
        return fetch('backend/regenerar_enlaces.php', { method: 'POST' })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                showToast('¡Enlaces regenerados correctamente!', 'success');
                if (typeof fetchServices === 'function') fetchServices();
                if (typeof window.fetchAndRenderWebServices === 'function') window.fetchAndRenderWebServices();
            } else {
                showToast(data.error || 'Error al regenerar.', 'error');
            }
        }).catch(err => showToast('Error de conexión con el servidor.', 'error'));
    });
}

window.showCalendarServiceSuccessModal = function(isEditing) {
    let modal = document.getElementById('calendarServiceSuccessModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'calendarServiceSuccessModal';
        modal.className = 'fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[10000] flex items-center justify-center p-4 transition-opacity duration-300';
        document.body.appendChild(modal);
    }
    modal.innerHTML = `
        <div class="bg-white rounded-3xl p-6 sm:p-8 max-w-sm w-full text-center shadow-2xl border border-slate-100 transform scale-100 transition-all relative overflow-hidden">
            <div class="w-16 h-16 rounded-3xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-4 shadow-sm">
                <span class="material-symbols-outlined text-4xl">check_circle</span>
            </div>
            <h3 class="text-xl font-extrabold text-slate-900 mb-2 font-display">${isEditing ? '¡Servicio Actualizado!' : '¡Servicio Creado con Éxito!'}</h3>
            <p class="text-xs text-slate-500 mb-5 leading-relaxed">El servicio ya se encuentra disponible en tu catálogo y en el calendario.</p>
            <p class="text-[11px] text-slate-400 font-semibold">Cerrando ventana automáticamente...</p>
        </div>
    `;
    modal.classList.remove('hidden');
    setTimeout(() => {
        if (modal) modal.classList.add('hidden');
        if (typeof closeServicesModal === 'function') closeServicesModal();
        else {
            const sm = document.getElementById('servicesModal');
            if (sm) sm.classList.add('hidden');
        }
    }, 1250);
};

function handleServiceFormSubmit(e) {
    e.preventDefault();
    const form = e.target;
    
    const h = parseInt(document.getElementById('serviceDurationH') ? document.getElementById('serviceDurationH').value : 0) || 0;
    const m = parseInt(document.getElementById('serviceDurationM') ? document.getElementById('serviceDurationM').value : 0) || 0;
    const totalDur = (h * 60) + m;
    if (totalDur <= 0) {
        if (typeof showToast === 'function') showToast('Ingresá una duración válida (en horas o minutos).', 'error');
        return;
    }
    if (document.getElementById('serviceDuration')) document.getElementById('serviceDuration').value = totalDur;

    if (typeof calCollectSvcHorarios === 'function') calCollectSvcHorarios();

    const formData = new FormData(form);
    if (document.getElementById('descEditor')) formData.set('descripcion', document.getElementById('descEditor').innerHTML);
    if (document.getElementById('serviceColor')) formData.set('color', document.getElementById('serviceColor').value || '#d11149');
    if (typeof calIsPremiumBusinessPlan === 'function' && !calIsPremiumBusinessPlan()) {
        formData.set('tipo_servicio', 'calendario');
        formData.set('capacidad', '1');
    }

    fetch('backend/gestionar_servicios.php', {
        method: 'POST',
        body: formData
    })
    .then(res => res.json())
    .then(data => {
        if (data.success) {
            showToast('Servicio guardado correctamente', 'success');
            if (typeof fetchServices === 'function') {
                const resFetch = fetchServices();
                if (resFetch && typeof resFetch.then === 'function') {
                    resFetch.then(() => {
                        if (typeof renderAdminWeeklyServices === 'function') renderAdminWeeklyServices();
                        if (typeof renderAdminWeeklyGrid === 'function') renderAdminWeeklyGrid();
                        if (typeof cal_renderCalendar === 'function') cal_renderCalendar();
                    });
                } else {
                    setTimeout(() => {
                        if (typeof renderAdminWeeklyServices === 'function') renderAdminWeeklyServices();
                        if (typeof renderAdminWeeklyGrid === 'function') renderAdminWeeklyGrid();
                        if (typeof cal_renderCalendar === 'function') cal_renderCalendar();
                    }, 350);
                }
            }
            resetServiceForm();
            const isEditingSvc = formData.get('id') && String(formData.get('id')).trim() !== '';
            if (typeof window.showCalendarServiceSuccessModal === 'function') {
                window.showCalendarServiceSuccessModal(isEditingSvc);
            }
        } else {
            showToast(data.error || 'Error al guardar el servicio', 'error');
        }
    }).catch(() => showToast('Error de conexión', 'error'));
}

function editService(id) {
    const service = services.find(s => String(s.id) === String(id));
    if (service) {
        document.getElementById('serviceFormTitle').textContent = 'Editar Servicio';
        document.getElementById('serviceId').value = service.id;
        document.getElementById('serviceName').value = service.nombre;
        const d = parseInt(service.duracion) || 0;
        if (document.getElementById('serviceDurationH')) document.getElementById('serviceDurationH').value = Math.floor(d / 60);
        if (document.getElementById('serviceDurationM')) document.getElementById('serviceDurationM').value = d % 60;
        if (document.getElementById('serviceDuration')) document.getElementById('serviceDuration').value = d;
        document.getElementById('servicePrice').value = service.precio || '';
        if (document.getElementById('serviceCapacidad')) document.getElementById('serviceCapacidad').value = service.capacidad || 1;
        if (document.getElementById('serviceColor')) document.getElementById('serviceColor').value = service.color || '#d11149';
        if (document.getElementById('serviceDescripcion')) document.getElementById('serviceDescripcion').value = service.descripcion || '';
        const tipoSvc = (service.tipo_servicio === 'alumnos' || (!service.tipo_servicio && (parseInt(service.cupo_maximo) > 1 || parseInt(service.capacidad) > 1))) ? 'alumnos' : 'calendario';
        const radCalEdit = document.getElementById(tipoSvc === 'alumnos' ? 'radioDestinoAlumnos' : 'radioDestinoCalendario');
        if (radCalEdit) radCalEdit.checked = true;
        if (typeof window.onCalendarServiceTipoChange === 'function') window.onCalendarServiceTipoChange(tipoSvc);
        if(document.getElementById('serviceProfessional')) document.getElementById('serviceProfessional').value = service.profesional || '';
        if(document.getElementById('serviceProfessionalEmail')) document.getElementById('serviceProfessionalEmail').value = service.email_profesional || '';
        if(document.getElementById('serviceProfessionalPhoto')) document.getElementById('serviceProfessionalPhoto').value = service.foto_profesional || '';
        if(document.getElementById('serviceProfessionalFile')) document.getElementById('serviceProfessionalFile').value = '';
        if(document.getElementById('serviceIcono')) {
            document.getElementById('serviceIcono').value = service.icono || 'local_florist';
            if (typeof window.syncIconDisplay === 'function') window.syncIconDisplay('serviceIcono');
        }
        if(document.getElementById('serviceImagen1')) document.getElementById('serviceImagen1').value = service.imagen1 || '';
        if(document.getElementById('descEditor')) document.getElementById('descEditor').innerHTML = service.descripcion || '';
        if (typeof calLoadSvcHorarios === 'function') calLoadSvcHorarios(service.horarios_especificos_json || null);
        document.getElementById('cancelEditBtn').classList.remove('hidden');
        document.getElementById('serviceForm')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}

function deleteService(id) {
    showConfirm('Eliminar Servicio', '¿Seguro que quieres eliminar este servicio permanentemente?', 'Eliminar', 'bg-red-500 hover:bg-red-600', () => {
        return fetch(`backend/gestionar_servicios.php?id=${id}`, { method: 'DELETE' })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                showToast('Servicio eliminado exitosamente', 'success');
                fetchServices(); 
            } else {
                showToast(data.error || 'Error al eliminar el servicio', 'error');
            }
        }).catch(() => showToast('Error de conexión', 'error'));
    });
}

function resetServiceForm() {
    const form = document.getElementById('serviceForm');
    if (form) form.reset();
    const serviceIdInput = document.getElementById('serviceId');
    if (serviceIdInput) serviceIdInput.value = '';
    if (document.getElementById('serviceCapacidad')) document.getElementById('serviceCapacidad').value = 1;
    if (document.getElementById('serviceColor')) document.getElementById('serviceColor').value = '#d11149';
    if (document.getElementById('serviceDescripcion')) document.getElementById('serviceDescripcion').value = '';
    const radCalReset = document.getElementById('radioDestinoCalendario');
    if (radCalReset) radCalReset.checked = true;
    if (typeof window.onCalendarServiceTipoChange === 'function') window.onCalendarServiceTipoChange('calendario');
    if(document.getElementById('serviceProfessional')) document.getElementById('serviceProfessional').value = '';
    if(document.getElementById('serviceProfessionalEmail')) document.getElementById('serviceProfessionalEmail').value = '';
    if(document.getElementById('serviceProfessionalPhoto')) document.getElementById('serviceProfessionalPhoto').value = '';
    if(document.getElementById('serviceIcono')) {
        document.getElementById('serviceIcono').value = 'local_florist';
        if (typeof window.syncIconDisplay === 'function') window.syncIconDisplay('serviceIcono');
    }
    if(document.getElementById('serviceImagen1')) document.getElementById('serviceImagen1').value = '';
    const fileInput = document.getElementById('serviceProfessionalFile');
    if(fileInput) {
        fileInput.value = '';
        if (fileInput._previewEl) {
            fileInput._previewEl.classList.add('hidden');
            fileInput._previewEl.src = '';
        }
    }
    if(document.getElementById('descEditor')) document.getElementById('descEditor').innerHTML = '';
    if (document.getElementById('serviceDurationH')) document.getElementById('serviceDurationH').value = '';
    if (document.getElementById('serviceDurationM')) document.getElementById('serviceDurationM').value = '';
    if (typeof calLoadSvcHorarios === 'function') calLoadSvcHorarios(null);
    const formTitle = document.getElementById('serviceFormTitle');
    if (formTitle) formTitle.textContent = 'Añadir Nuevo Servicio';
    const cancelBtn = document.getElementById('cancelEditBtn');
    if (cancelBtn) cancelBtn.classList.add('hidden');
}

window.getServiceDepositAmount = function(svc) {
    if (!svc) return 0;
    const precio = parseFloat(svc.precio || 0) || 0;
    const senaFija = parseFloat(svc.precio_sena || 0) || 0;
    if (senaFija > 0) return Math.round(senaFija);
    const cfg = window.businessWebConfig || {};
    const pct = parseInt(cfg.porcentaje_sena || 0, 10) || 0;
    const senaActiva = (cfg.reserva_sena_1h == 1 || cfg.reserva_sena_1h === true);
    if (!senaActiva || precio <= 0 || pct <= 0 || pct >= 100) return 0;
    return Math.round(precio * (pct / 100));
};

window.updateClientEditorialHeader = function(isClientMode) {
    const shell = document.getElementById('clientEditorialShell');
    if (!shell) return;
    shell.classList.toggle('hidden', !isClientMode);
};

window.updateWizardStepper = function(stepNum) {
    const step = Math.max(1, Math.min(3, parseInt(stepNum, 10) || 1));
    const names = { 1: 'Servicio', 2: 'Profesional', 3: 'Fecha y horario' };
    const nameEl = document.getElementById('wizardStepName');
    const countEl = document.getElementById('wizardStepCounter');
    if (nameEl) nameEl.textContent = names[step] || 'Servicio';
    if (countEl) countEl.textContent = `Paso ${step} de 3`;
    for (let i = 1; i <= 3; i++) {
        const bar = document.getElementById('wizardStepBar' + i);
        if (bar) {
            if (i <= step) {
                bar.className = 'h-1 rounded-full bg-primary transition-all duration-300';
            } else {
                bar.className = 'h-1 rounded-full bg-slate-200 dark:bg-slate-700 transition-all duration-300';
            }
        }
        const pill = document.getElementById('wizardStepPill' + i);
        if (pill) {
            const badge = pill.querySelector('span:first-child');
            if (i < step) {
                pill.className = 'inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400';
                if (badge) {
                    badge.className = 'w-5 h-5 rounded-full bg-emerald-500 text-white text-[11px] font-bold flex items-center justify-center shrink-0';
                    badge.textContent = '✓';
                }
            } else if (i === step) {
                pill.className = 'inline-flex items-center gap-1.5 text-xs font-semibold text-primary';
                if (badge) {
                    badge.className = 'w-5 h-5 rounded-full bg-primary text-white text-[11px] font-bold flex items-center justify-center shrink-0';
                    badge.textContent = String(i);
                }
            } else {
                pill.className = 'inline-flex items-center gap-1.5 text-xs font-medium text-slate-400';
                if (badge) {
                    badge.className = 'w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 text-[11px] font-bold flex items-center justify-center shrink-0';
                    badge.textContent = String(i);
                }
            }
        }
    }
};

window.toggleWizardServiceSearch = function() {
    const wrap = document.getElementById('wizardServiceSearchWrap');
    const inp = document.getElementById('wizardServiceSearchInput');
    if (!wrap) return;
    wrap.classList.toggle('hidden');
    if (!wrap.classList.contains('hidden') && inp) {
        inp.focus();
    } else if (inp) {
        inp.value = '';
        window.filterWizardServices('');
    }
};

window.filterWizardServices = function(query) {
    const q = String(query || '').trim().toLowerCase();
    const sList = document.getElementById('wizardServicesList');
    if (!sList) return;
    const cards = sList.querySelectorAll('[data-wizard-service-name]');
    let visibleCount = 0;
    cards.forEach(c => {
        const name = String(c.getAttribute('data-wizard-service-name') || '').toLowerCase();
        const show = !q || name.includes(q);
        c.classList.toggle('hidden', !show);
        if (show) visibleCount++;
    });
    let emptySearch = document.getElementById('wizardSearchEmpty');
    if (visibleCount === 0 && q) {
        if (!emptySearch) {
            emptySearch = document.createElement('div');
            emptySearch.id = 'wizardSearchEmpty';
            emptySearch.className = 'p-6 text-center text-xs sm:text-sm text-slate-400 bg-white rounded-2xl border border-slate-100';
            sList.appendChild(emptySearch);
        }
        emptySearch.textContent = `No encontramos servicios que coincidan con "${query}".`;
        emptySearch.classList.remove('hidden');
    } else if (emptySearch) {
        emptySearch.classList.add('hidden');
    }
};

window.shareClientBookingLink = function() {
    const shareUrl = window.location.href;
    const bizTitle = document.getElementById('clientBizName')?.textContent || 'Agendatina';
    if (navigator.share) {
        navigator.share({ title: bizTitle, text: `Reservá tu turno en ${bizTitle}`, url: shareUrl }).catch(() => {});
        return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareUrl).then(() => {
            if (typeof showToast === 'function') showToast('¡Enlace copiado para compartir!', 'success');
        }).catch(() => {});
    }
};

function initWizard() {
    const effectiveIsAdmin = isAdmin && !isPreviewMode;
    const wizardOverlay = document.getElementById('wizardOverlay');
    const mainContent = document.getElementById('mainContent');
    const adminView = document.getElementById('adminWeeklyView');
    
    if (effectiveIsAdmin) {
        if (typeof window.updateClientEditorialHeader === 'function') window.updateClientEditorialHeader(false);
        if (wizardOverlay) wizardOverlay.classList.add('hidden');
        if (mainContent) mainContent.classList.add('hidden');
        
        if (adminView) {
            adminView.classList.remove('hidden');
            initAdminWeeklyServices();
        }
        return;
    } else {
        if (adminView) adminView.classList.add('hidden');
        if (wizardOverlay) wizardOverlay.classList.remove('hidden');
        if (mainContent) mainContent.classList.add('hidden');
        if (typeof window.updateClientEditorialHeader === 'function') window.updateClientEditorialHeader(true);
        if (typeof window.updateWizardStepper === 'function') window.updateWizardStepper(1);
    }

    const sList = document.getElementById('wizardServicesList');
    if (!sList) {
        if (wizardOverlay) wizardOverlay.classList.add('hidden');
        if (mainContent) mainContent.classList.remove('hidden');
        cal_fetchBookedTimesWeekly();
        return;
    }

    if (sList && !document.getElementById('wizardCategoryBar')) {
        const wrapper = document.createElement('div');
        wrapper.className = 'relative w-full mb-4';

        const catBar = document.createElement('div');
        catBar.id = 'wizardCategoryBar';
        catBar.className = 'flex gap-2 overflow-x-auto pb-1 custom-scrollbar';
        catBar.innerHTML = `<button type="button" class="px-4 py-1.5 rounded-full font-semibold text-xs sm:text-sm shrink-0 bg-primary/10 text-primary border border-primary/20 shadow-2xs">Todos</button>`;
        
        wrapper.appendChild(catBar);
        sList.parentElement.insertBefore(wrapper, sList);
    }

    sList.innerHTML = '';
    const uniqueServices = [...new Set(services.map(s => s.nombre))];
    if (uniqueServices.length === 0) {
        if (isAdmin) {
            sList.innerHTML = `
                <div class="text-center py-8 bg-white rounded-2xl border border-slate-100 shadow-xs px-4">
                    <div class="w-14 h-14 bg-slate-50 border border-slate-100 text-slate-400 rounded-2xl flex items-center justify-center mx-auto mb-3">
                        <span class="material-symbols-outlined text-2xl">spa</span>
                    </div>
                    <p class="text-slate-900 font-semibold mb-1 text-base">Aún no tenés servicios cargados</p>
                    <p class="text-xs sm:text-sm text-slate-500 mb-4">Agregá tu primer servicio desde el panel para empezar a recibir turnos.</p>
                    <button type="button" onclick="window.location.href='servicios.html'" class="inline-block bg-primary text-white font-semibold py-2.5 px-5 rounded-xl hover:opacity-95 transition-all text-xs sm:text-sm">Crear mi primer servicio</button>
                </div>
            `;
        } else {
            sList.innerHTML = `
                <div class="text-center py-8 bg-white rounded-2xl border border-slate-100 shadow-xs px-4">
                    <div class="w-14 h-14 bg-slate-50 border border-slate-100 text-slate-400 rounded-2xl flex items-center justify-center mx-auto mb-3">
                        <span class="material-symbols-outlined text-2xl">event_busy</span>
                    </div>
                    <p class="text-slate-900 font-semibold mb-1 text-base">Servicios no disponibles</p>
                    <p class="text-xs sm:text-sm text-slate-500">Este negocio aún no tiene servicios publicados en este momento.</p>
                </div>
            `;
        }
        return;
    }

    uniqueServices.forEach(sName => {
        const sMatches = services.filter(s => s.nombre === sName);
        if (sMatches.length === 0) return;
        const primaryMatch = sMatches[0];
        const validPrices = sMatches.map(s => parseFloat(s.precio) || 0).filter(pr => pr > 0);
        const minPrice = validPrices.length > 0 ? Math.min(...validPrices) : 0;
        const hasMultiplePrices = validPrices.length > 1 && Math.min(...validPrices) !== Math.max(...validPrices);
        let priceDisplay = minPrice > 0 ? `${hasMultiplePrices ? 'Desde ' : ''}$${minPrice.toLocaleString('es-AR')}` : '';
        if (!priceDisplay) {
            const hasPkgs = sMatches.some(s => {
                try {
                    const pk = typeof s.precios_paquetes_json === 'string' ? JSON.parse(s.precios_paquetes_json || '[]') : (s.precios_paquetes_json || []);
                    return Array.isArray(pk) && pk.length > 0;
                } catch(e) { return false; }
            });
            if (hasPkgs) priceDisplay = 'Tarifas por Pases';
        }

        const dur = primaryMatch.duracion;
        const formattedDur = formatDuracionText(dur);
        const depositAmt = window.getServiceDepositAmount(primaryMatch);
        const svcImg = primaryMatch.imagen1 || '';

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('data-wizard-service-name', sName);
        btn.className = 'w-full text-left p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 hover:border-primary/45 shadow-xs hover:shadow-md transition-all bg-white dark:bg-slate-900/90 flex items-center gap-3.5 group cursor-pointer';
        btn.innerHTML = `
            <div class="w-12 h-12 rounded-2xl bg-primary/10 text-primary border border-primary/15 flex items-center justify-center shrink-0 overflow-hidden">
                ${svcImg ? `<img src="${escapeHtml(svcImg)}" alt="${escapeHtml(sName)}" class="w-full h-full object-cover">` : `<span class="material-symbols-outlined text-[22px]">spa</span>`}
            </div>
            <div class="min-w-0 flex-1 space-y-0.5">
                <p class="font-semibold text-slate-900 dark:text-white text-[15px] sm:text-base leading-snug truncate">${escapeHtml(sName)}</p>
                ${priceDisplay ? `<p class="text-sm sm:text-[15px] font-bold text-slate-800 dark:text-slate-100 leading-tight">${priceDisplay}</p>` : ''}
                <div class="flex items-center flex-wrap gap-1.5 pt-0.5">
                    <span class="text-xs text-slate-500 dark:text-slate-400 font-medium">${formattedDur}</span>
                    ${depositAmt > 0 ? `<span class="text-[11px] font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded-full">Seña $${depositAmt.toLocaleString('es-AR')}</span>` : ''}
                </div>
            </div>
            <span class="material-symbols-outlined text-[20px] text-slate-400 group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0">chevron_right</span>
        `;
        btn.onclick = () => selectWizardService(sName);
        sList.appendChild(btn);
    });
    
    setupWizardCategoryArrows();
}

function setupWizardCategoryArrows() {
    const catBar = document.getElementById('wizardCategoryBar');
    if (!catBar) return;

    if (document.getElementById('scrollWizardCatLeft')) {
        updateWizardCategoryArrows();
        return;
    }

    const wrapper = catBar.parentElement;

    const btnLeft = document.createElement('button');
    btnLeft.id = 'scrollWizardCatLeft';
    btnLeft.className = 'absolute left-0 top-1/2 -translate-y-1/2 -ml-3 sm:-ml-5 z-10 bg-white shadow-md rounded-full w-8 h-8 flex items-center justify-center text-primary border border-slate-200 hover:bg-slate-50 transition-colors hidden';
    btnLeft.innerHTML = '<span class="material-symbols-outlined text-[20px]">chevron_left</span>';
    btnLeft.onclick = (e) => { e.preventDefault(); catBar.scrollBy({ left: -150, behavior: 'smooth' }); };

    const btnRight = document.createElement('button');
    btnRight.id = 'scrollWizardCatRight';
    btnRight.className = 'absolute right-0 top-1/2 -translate-y-1/2 -mr-3 sm:-mr-5 z-10 bg-white shadow-md rounded-full w-8 h-8 flex items-center justify-center text-primary border border-slate-200 hover:bg-slate-50 transition-colors hidden';
    btnRight.innerHTML = '<span class="material-symbols-outlined text-[20px]">chevron_right</span>';
    btnRight.onclick = (e) => { e.preventDefault(); catBar.scrollBy({ left: 150, behavior: 'smooth' }); };

    wrapper.appendChild(btnLeft);
    wrapper.appendChild(btnRight);

    catBar.addEventListener('scroll', updateWizardCategoryArrows);
    window.addEventListener('resize', updateWizardCategoryArrows);
    setTimeout(updateWizardCategoryArrows, 150);
}

function updateWizardCategoryArrows() {
    const catBar = document.getElementById('wizardCategoryBar');
    const btnLeft = document.getElementById('scrollWizardCatLeft');
    const btnRight = document.getElementById('scrollWizardCatRight');
    if (!catBar || !btnLeft || !btnRight) return;

    btnLeft.style.display = catBar.scrollLeft > 5 ? 'flex' : 'none';
    btnRight.style.display = catBar.scrollLeft < (catBar.scrollWidth - catBar.clientWidth - 5) ? 'flex' : 'none';
}

function selectWizardService(sName) {
    weeklySelectedService = sName;
    document.getElementById('step1Modal').classList.add('hidden');
    document.getElementById('step2Modal').classList.remove('hidden');
    if (typeof window.updateWizardStepper === 'function') window.updateWizardStepper(2);

    const pList = document.getElementById('wizardProfList');
    pList.innerHTML = '';
    
    const matchingServices = services.filter(s => s.nombre === sName);
    const rawProfs = matchingServices.map(s => (s.profesional || '').trim()).filter(p => p !== '' && p !== 'Cualquiera (Sin preferencia)' && p !== 'Todos' && p !== 'Sin Asignar');
    
    // Deduplicar respetando coincidencias de nombres
    const uniqueProfs = [];
    rawProfs.forEach(p => {
        const exists = uniqueProfs.find(u => u.toLowerCase() === p.toLowerCase() || u.toLowerCase().startsWith(p.toLowerCase()) || p.toLowerCase().startsWith(u.toLowerCase()));
        if (!exists) {
            uniqueProfs.push(p);
        }
    });

    const createProfBtn = (pName, display, icon, metaText = '') => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'w-full text-left p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 hover:border-primary/45 shadow-xs hover:shadow-md transition-all bg-white dark:bg-slate-900/90 flex items-center gap-3.5 group cursor-pointer';
        btn.innerHTML = `
            <div class="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0 overflow-hidden border border-primary/15">
                ${icon ? `<img src="${escapeHtml(icon)}" class="w-full h-full object-cover">` : `<span class="material-symbols-outlined text-[22px]">${pName === 'Cualquiera' ? 'groups' : 'person'}</span>`}
            </div>
            <div class="flex-1 min-w-0">
                <p class="font-semibold text-slate-900 dark:text-white text-[15px] sm:text-base truncate">${escapeHtml(display)}</p>
                ${metaText ? `<p class="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5 truncate">${metaText}</p>` : ''}
            </div>
            <span class="material-symbols-outlined text-[20px] text-slate-400 group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0">chevron_right</span>
        `;
        btn.onclick = () => selectWizardProf(pName);
        return btn;
    };

    if (uniqueProfs.length === 0) {
        const baseMatch = matchingServices[0];
        const basePrice = parseFloat(baseMatch?.precio || 0);
        const baseDur = baseMatch ? formatDuracionText(baseMatch.duracion) : '';
        const baseDep = window.getServiceDepositAmount(baseMatch);
        const baseMeta = [baseDur, basePrice > 0 ? `$${basePrice.toLocaleString('es-AR')}` : '', baseDep > 0 ? `Seña $${baseDep.toLocaleString('es-AR')}` : ''].filter(Boolean).join(' · ');
        pList.appendChild(createProfBtn('Cualquiera', 'Profesional disponible', baseMatch ? (baseMatch.foto_profesional || baseMatch.imagen1) : null, baseMeta));
    } else {
        uniqueProfs.forEach(p => {
            const sMatch = matchingServices.find(s => window.isSameProf ? window.isSameProf(s.profesional, p) : ((s.profesional || '').toLowerCase().includes(p.toLowerCase()) || p.toLowerCase().includes((s.profesional || '').toLowerCase())));
            const pPrice = parseFloat(sMatch?.precio || 0);
            const pDur = sMatch ? formatDuracionText(sMatch.duracion) : '';
            const pDep = window.getServiceDepositAmount(sMatch);
            const meta = [pDur, pPrice > 0 ? `$${pPrice.toLocaleString('es-AR')}` : '', pDep > 0 ? `Seña $${pDep.toLocaleString('es-AR')}` : ''].filter(Boolean).join(' · ');
            pList.appendChild(createProfBtn(p, p, sMatch ? (sMatch.foto_profesional || sMatch.imagen1) : null, meta));
        });
    }
}

function backToStep1() {
    document.getElementById('step2Modal').classList.add('hidden');
    document.getElementById('step1Modal').classList.remove('hidden');
    if (typeof window.updateWizardStepper === 'function') window.updateWizardStepper(1);
}

function selectWizardProf(pName) {
    weeklySelectedProf = pName;
    if (typeof window.updateWizardStepper === 'function') window.updateWizardStepper(3);
    
    const wizardOverlay = document.getElementById('wizardOverlay');
    if (wizardOverlay) wizardOverlay.classList.add('hidden');
    
    const mainContent = document.getElementById('mainContent');
    if (mainContent) mainContent.classList.remove('hidden');
    
    globalSelectedProfessional = pName === 'Cualquiera' ? 'Cualquiera (Sin preferencia)' : pName;
    
    const sumService = document.getElementById('summaryService');
    if (sumService) sumService.textContent = weeklySelectedService;
    
    const sumProf = document.getElementById('summaryProf');
    if (sumProf) sumProf.innerHTML = `<span class="material-symbols-outlined text-[15px] text-slate-400">person</span> ${pName === 'Cualquiera' ? 'Profesional disponible' : escapeHtml(pName)}`;

    const sumPriceSena = document.getElementById('summaryPriceSena');
    if (sumPriceSena) {
        const matchedSvc = services.find(s => s.nombre === weeklySelectedService && (pName === 'Cualquiera' || (window.isSameProf ? window.isSameProf(s.profesional, pName) : s.profesional === pName)))
            || services.find(s => s.nombre === weeklySelectedService);
        if (matchedSvc) {
            const pVal = parseFloat(matchedSvc.precio || 0) || 0;
            const dVal = window.getServiceDepositAmount(matchedSvc);
            const parts = [formatDuracionText(matchedSvc.duracion)];
            if (pVal > 0) parts.push(`$${pVal.toLocaleString('es-AR')}`);
            if (dVal > 0) parts.push(`Seña $${dVal.toLocaleString('es-AR')}`);
            sumPriceSena.textContent = parts.join(' · ');
            sumPriceSena.classList.remove('hidden');
        } else {
            sumPriceSena.classList.add('hidden');
        }
    }
    
    const wServ = document.getElementById('weeklyServicio');
    if (wServ) wServ.value = weeklySelectedService;
    
    const wProf = document.getElementById('weeklyProfesional');
    if (wProf) wProf.value = globalSelectedProfessional;

    const serviceSelect = document.getElementById('serviceSelect');
    if (serviceSelect) {
        const opts = Array.from(serviceSelect.options);
        if (!opts.some(o => o.value === weeklySelectedService)) {
            serviceSelect.innerHTML += `<option value="${weeklySelectedService}">${weeklySelectedService}</option>`;
        }
        serviceSelect.value = weeklySelectedService;
    }

    const profSelect = document.getElementById('profesionalSelect');
    if (profSelect) {
        const opts = Array.from(profSelect.options);
        if (!opts.some(o => o.value === globalSelectedProfessional)) {
            profSelect.innerHTML += `<option value="${globalSelectedProfessional}">${globalSelectedProfessional}</option>`;
        }
        profSelect.value = globalSelectedProfessional;
    }

    cal2_selectedDate = null;
    cal2_selectedTime = null;
    cal_fetchBookedTimesWeekly();
}

var adminWeeklySelectedService = null;
var adminWeeklySelectedProf = null;

function renderAdminWeeklyServices() {
    const container = document.getElementById('adminWeeklyServices');
    if (!container) return;
    container.innerHTML = '';
    
    const relevantServices = (window.currentUserIsProfOnlyOwn && window.currentProfOnlyOwnName)
        ? services.filter(s => s.profesional && window.isSameProf(s.profesional, window.currentProfOnlyOwnName))
        : services;

    const uniqueServices = [...new Set(relevantServices.map(s => s.nombre))];
    if (uniqueServices.length === 0) {
        container.innerHTML = '<p class="text-xs font-bold text-slate-400 py-2">No hay servicios configurados.</p>';
        return;
    }

    const isSpecificProf = adminWeeklySelectedProf && adminWeeklySelectedProf !== 'todos' && adminWeeklySelectedProf !== 'Cualquiera (Sin preferencia)';

    let profServicesNames = [];
    if (isSpecificProf) {
        profServicesNames = services
            .filter(s => window.isSameProf(s.profesional, adminWeeklySelectedProf))
            .map(s => s.nombre);
    }

    // Si adminWeeklySelectedService es 'todos' o null (o no coincide), no forzar uno obligatorio cuando está en 'todos los profesionales'
    if (adminWeeklySelectedService && !uniqueServices.includes(adminWeeklySelectedService) && adminWeeklySelectedService !== 'todos') {
        adminWeeklySelectedService = null;
    }

    // Botón "Todos los servicios" para no obligar a filtrar por un único servicio
    const isTodosServiciosActive = !adminWeeklySelectedService || adminWeeklySelectedService === 'todos';
    const btnTodosServ = document.createElement('button');
    btnTodosServ.className = isTodosServiciosActive
        ? 'px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-1.5 shrink-0 cursor-pointer transition-all border shadow-md bg-gradient-to-r from-[#D11149] to-[#FC8712] text-white border-transparent scale-[1.02] ring-2 ring-rose-500/20'
        : 'px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-1.5 shrink-0 cursor-pointer transition-all border shadow-2xs bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200/90 dark:border-slate-700/80 hover:border-[#D11149]';
    btnTodosServ.innerHTML = `<span class="material-symbols-outlined text-[16px]">apps</span> <span>Todos los servicios</span>`;
    btnTodosServ.onclick = () => {
        adminWeeklySelectedService = 'todos';
        renderAdminWeeklyServices();
        renderAdminWeeklyProfs();
        cal_fetchBookedTimesWeeklyAdmin();
    };
    container.appendChild(btnTodosServ);

    uniqueServices.forEach(sName => {
        const btn = document.createElement('button');
        const isActive = (sName === adminWeeklySelectedService);
        const isOfferedByCurrentProf = isSpecificProf && profServicesNames.includes(sName);
        
        let btnStyle = '';
        if (isActive) {
            btnStyle = 'px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-1.5 shrink-0 cursor-pointer transition-all border shadow-md bg-[#D11149] text-white border-[#D11149] scale-[1.02] ring-2 ring-[#D11149]/20';
        } else if (isSpecificProf) {
            if (isOfferedByCurrentProf) {
                btnStyle = 'px-3.5 py-2 rounded-xl text-xs sm:text-sm font-black flex items-center gap-1.5 shrink-0 cursor-pointer transition-all border-2 shadow-2xs bg-rose-50 dark:bg-rose-950/50 text-[#D11149] dark:text-rose-300 border-rose-300 dark:border-rose-700 hover:bg-rose-100 dark:hover:bg-rose-900/60 ring-1 ring-rose-200/50';
            } else {
                btnStyle = 'px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-all border shadow-2xs bg-slate-50/70 dark:bg-slate-800/40 text-slate-400 dark:text-slate-500 border-slate-200/70 dark:border-slate-800 opacity-60 hover:opacity-100 hover:border-slate-400';
            }
        } else {
            btnStyle = 'px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-1.5 shrink-0 cursor-pointer transition-all border shadow-2xs bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200/90 dark:border-slate-700/80 hover:border-[#D11149]';
        }
        
        const sMatch = services.find(s => s.nombre === sName);
        const iconToUse = sMatch?.icono || 'calendar_month';
        let iconHtml = '';
        if (iconToUse.startsWith('http') || iconToUse.startsWith('data:') || iconToUse.includes('/')) {
            iconHtml = `<img src="${iconToUse}" class="w-4 h-4 rounded-sm object-cover shrink-0">`;
        } else {
            iconHtml = `<span class="material-symbols-outlined text-[16px]">${iconToUse}</span>`;
        }

        let extraBadge = '';
        if (!isActive && isSpecificProf && isOfferedByCurrentProf) {
            extraBadge = '<span class="material-symbols-outlined text-[14px] text-[#D11149] dark:text-rose-300">verified</span>';
        }

        btn.className = btnStyle;
        btn.innerHTML = `${iconHtml} <span>${sName}</span> ${extraBadge}`;
        
        btn.onclick = () => {
            if (adminWeeklySelectedService === sName) {
                adminWeeklySelectedService = 'todos';
            } else {
                adminWeeklySelectedService = sName;
                
                if (isSpecificProf && !profServicesNames.includes(sName)) {
                    const rawMatching = services
                        .filter(s => s.nombre === sName && s.profesional && s.profesional.trim() !== '' && s.profesional !== 'Cualquiera (Sin preferencia)')
                        .map(s => s.profesional.trim());
                    const allProfs = getUniqueProfessionals();
                    const matchedProfs = allProfs.filter(p => rawMatching.some(m => window.isSameProf(m, p)));
                    
                    if (matchedProfs.length > 0) {
                        adminWeeklySelectedProf = matchedProfs[0];
                        globalSelectedProfessional = matchedProfs[0];
                    } else {
                        adminWeeklySelectedProf = 'todos';
                        globalSelectedProfessional = '';
                    }
                }
            }

            renderAdminWeeklyServices();
            renderAdminWeeklyProfs();
            cal_fetchBookedTimesWeeklyAdmin();
        };
        container.appendChild(btn);
    });
}

function initAdminWeeklyServices() {
    if (window.currentUserIsProfOnlyOwn && window.currentProfOnlyOwnName) {
        adminWeeklySelectedProf = window.currentProfOnlyOwnName;
        globalSelectedProfessional = window.currentProfOnlyOwnName;
    } else {
        if (!adminWeeklySelectedProf) adminWeeklySelectedProf = 'todos';
    }
    if (!adminWeeklySelectedService) adminWeeklySelectedService = 'todos';
    renderAdminWeeklyServices();
    renderAdminWeeklyProfs();
    cal_fetchBookedTimesWeeklyAdmin();
}

function renderAdminWeeklyProfs() {
    const container = document.getElementById('adminWeeklyProfs');
    if (!container) return;
    container.innerHTML = '';
    
    if (window.currentUserIsProfOnlyOwn && window.currentProfOnlyOwnName) {
        adminWeeklySelectedProf = window.currentProfOnlyOwnName;
        globalSelectedProfessional = window.currentProfOnlyOwnName;
        const myBadge = document.createElement('div');
        myBadge.className = 'px-3.5 py-2 rounded-xl text-xs sm:text-sm font-black flex items-center gap-1.5 shrink-0 border-2 shadow-2xs bg-amber-100 dark:bg-amber-950/70 text-[#FC8712] dark:text-amber-400 border-amber-400 dark:border-amber-600 ring-2 ring-amber-300/40';
        myBadge.innerHTML = `<span class="material-symbols-outlined text-[16px]">person</span><span>${escapeHtml(window.currentProfOnlyOwnName)}</span>`;
        container.appendChild(myBadge);
        return;
    }
    
    // Obtenemos solo los profesionales que tienen asignado al menos 1 servicio o turnos (excluyendo Agendatina DEMO u otros sin servicios)
    const allProfs = getUniqueProfessionals();
    const profDisplayMap = window.formatProfDisplayNames(allProfs);

    // Si el negocio tiene un solo profesional (o ninguno asignado explícitamente), ocultar "Todos los profesionales"
    // y mantener todos los turnos del negocio visibles automáticamente sin filtro restrictivo
    if (allProfs.length <= 1) {
        adminWeeklySelectedProf = 'todos';
        globalSelectedProfessional = '';
        const soloName = allProfs.length === 1 ? (profDisplayMap[allProfs[0]] || allProfs[0]) : 'Profesional único';
        const soloBadge = document.createElement('div');
        soloBadge.className = 'px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-1.5 shrink-0 border shadow-sm bg-[#FC8712] text-white border-[#FC8712]';
        soloBadge.innerHTML = `<span class="material-symbols-outlined text-[16px]">person</span><span>${escapeHtml(soloName)}</span>`;
        container.appendChild(soloBadge);
        return;
    }

    let matchingProfs = [];
    let otherProfs = [];
    
    if (adminWeeklySelectedService) {
        const rawMatching = services
            .filter(s => s.nombre === adminWeeklySelectedService && s.profesional && s.profesional.trim() !== '' && s.profesional !== 'Cualquiera (Sin preferencia)')
            .map(s => s.profesional.trim());
        matchingProfs = allProfs.filter(p => rawMatching.some(m => window.isSameProf(m, p)));
        otherProfs = allProfs.filter(p => !matchingProfs.includes(p));
    } else {
        matchingProfs = allProfs;
    }

    const defaultBtnStyle = 'px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-1.5 shrink-0 cursor-pointer transition-all border shadow-2xs bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#FC8712]';
    const activeBtnStyle = 'px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-1.5 shrink-0 cursor-pointer transition-all border shadow-md bg-[#FC8712] text-white border-[#FC8712] scale-[1.02] ring-2 ring-[#FC8712]/20';
    const activeTodosStyle = 'px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-1.5 shrink-0 cursor-pointer transition-all border shadow-md bg-gradient-to-r from-[#D11149] to-[#FC8712] text-white border-transparent scale-[1.02] ring-2 ring-[#FC8712]/20';

    // 1. Botón "Todos los profesionales" (solo cuando hay 2 o más profesionales)
    const isTodosActive = adminWeeklySelectedProf === 'todos' || !adminWeeklySelectedProf;
    const btnTodos = document.createElement('button');
    btnTodos.className = isTodosActive ? activeTodosStyle : defaultBtnStyle;
    btnTodos.innerHTML = `<span class="material-symbols-outlined text-[16px]">groups</span> <span>Todos los profesionales</span>`;
    btnTodos.onclick = () => {
        adminWeeklySelectedProf = 'todos';
        adminWeeklySelectedService = 'todos';
        globalSelectedProfessional = '';
        renderAdminWeeklyServices();
        renderAdminWeeklyProfs();
        cal_fetchBookedTimesWeeklyAdmin();
    };
    container.appendChild(btnTodos);
    
    // 2. Botones individuales para cada profesional
    const createProfBtn = (pName, isAssociatedWithService) => {
        const btn = document.createElement('button');
        const isActive = adminWeeklySelectedProf === pName;
        const displayLabel = profDisplayMap[pName] || pName;

        let style = '';
        if (isActive) {
            style = activeBtnStyle;
        } else if (isAssociatedWithService) {
            // Fuertemente destacado en color ámbar/naranja para indicar que atiende este servicio
            style = 'px-3.5 py-2 rounded-xl text-xs sm:text-sm font-black flex items-center gap-1.5 shrink-0 cursor-pointer transition-all border-2 shadow-2xs bg-amber-100 dark:bg-amber-950/70 text-[#FC8712] dark:text-amber-400 border-amber-400 dark:border-amber-600 ring-2 ring-amber-300/40 hover:bg-amber-200 dark:hover:bg-amber-900/60';
        } else {
            // No asociado al servicio seleccionado: estilo atenuado pero clickeable
            style = 'px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer transition-all border shadow-2xs bg-slate-50/70 dark:bg-slate-800/40 text-slate-400 dark:text-slate-500 border-slate-200/70 dark:border-slate-800 opacity-65 hover:opacity-100 hover:border-slate-400';
        }

        const iconName = isAssociatedWithService ? 'check_circle' : 'person';
        btn.className = style;
        btn.innerHTML = `<span class="material-symbols-outlined text-[16px]">${iconName}</span> <span>${displayLabel}</span>`;
        
        btn.onclick = () => {
            const profServices = services.filter(s => window.isSameProf(s.profesional, pName));
            if (profServices.length > 0) {
                const currentMatches = profServices.some(s => s.nombre === adminWeeklySelectedService);
                if (!currentMatches) {
                    adminWeeklySelectedService = profServices[0].nombre;
                }
            }

            adminWeeklySelectedProf = pName;
            globalSelectedProfessional = pName;
            
            renderAdminWeeklyServices();
            renderAdminWeeklyProfs();
            cal_fetchBookedTimesWeeklyAdmin();
        };
        return btn;
    };
    
    matchingProfs.forEach(p => container.appendChild(createProfBtn(p, true)));
    otherProfs.forEach(p => container.appendChild(createProfBtn(p, false)));
}

function cal_fetchBookedTimesWeeklyAdmin() {
    let targetProf = adminWeeklySelectedProf;
    if (window.currentUserIsProfOnlyOwn && window.currentProfOnlyOwnName) {
        targetProf = window.currentProfOnlyOwnName;
        adminWeeklySelectedProf = window.currentProfOnlyOwnName;
        globalSelectedProfessional = window.currentProfOnlyOwnName;
    }
    let url = negocioSlug ? `backend/obtener_turnos_ocupados.php?n=${negocioSlug}` : `backend/obtener_turnos_ocupados.php`;
    if (targetProf && targetProf !== 'todos' && targetProf !== 'Cualquiera (Sin preferencia)' && targetProf !== 'columnas') {
        url += (url.includes('?') ? '&' : '?') + `p=${encodeURIComponent(targetProf)}`;
    }
    Promise.all([
        fetch(url).then(res => res.json()),
        fetchAllAppointments() // Asegura que los detalles de los turnos estén listos
    ]).then(([bookedData]) => { 
        cal_bookedSlots = bookedData; 
        if (bookedData && bookedData._config) {
            if (bookedData._config.es_profesional_propio && bookedData._config.profesional_fijado) {
                window.currentUserIsProfOnlyOwn = true;
                window.currentProfOnlyOwnName = bookedData._config.profesional_fijado;
                globalSelectedProfessional = bookedData._config.profesional_fijado;
                adminWeeklySelectedProf = bookedData._config.profesional_fijado;

                const filterContainer = document.getElementById('calendarViewFilterContainer');
                if (filterContainer) filterContainer.style.setProperty('display', 'none', 'important');
            }
            window.businessWebConfig = Object.assign(window.businessWebConfig || {}, bookedData._config);
            if (typeof window.syncCouponFieldVisibility === 'function') window.syncCouponFieldVisibility(window.businessWebConfig);
        }
        renderAdminWeeklyGrid(); 
        
        const gl = document.getElementById('globalLoader');
        if (gl) {
            gl.classList.add('opacity-0');
            setTimeout(() => gl.classList.add('hidden'), 150);
        }
    }).catch(err => {
        console.error('Error:', err);
        const gl = document.getElementById('globalLoader');
        if (gl) {
            gl.classList.add('opacity-0');
            setTimeout(() => gl.classList.add('hidden'), 150);
        }
    });
}

var adminWeeklyMobileMode = 'day';
var adminWeeklyMobileDayIdx = null;
var adminWeeklyExpandedDay = null; // 'YYYY-MM-DD' cuando un día está expandido a ancho completo

window.setAdminWeeklyMobileMode = function(mode) {
    adminWeeklyMobileMode = (mode === 'week') ? 'week' : 'day';
    if (mode === 'week') adminWeeklyExpandedDay = null;
    renderAdminWeeklyGrid();
};

window.toggleAdminWeeklyExpandedDay = function(dateStr) {
    if (!dateStr) {
        adminWeeklyExpandedDay = null;
    } else if (adminWeeklyExpandedDay === dateStr) {
        adminWeeklyExpandedDay = null;
    } else {
        adminWeeklyExpandedDay = dateStr;
    }
    renderAdminWeeklyGrid();
};

window.goToAdminCurrentWeek = function() {
    weekStartDate = window.getStartOfWeek(new Date());
    adminWeeklyMobileDayIdx = null;
    adminWeeklyExpandedDay = null;
    renderAdminWeeklyGrid();
};

function renderAdminWeeklyGrid() {
    const grid = document.getElementById('adminWeeklyGrid');
    if (!grid) return;
    grid.innerHTML = '';
    
    weekStartDate = window.getStartOfWeek(weekStartDate);
    
    const effectiveIsAdmin = isAdmin && !isPreviewMode;
    const monthYearEl = document.getElementById('adminWeekMonthYear');
    if (monthYearEl) {
        const majorityDate = window.getWeekMajorityMonthDate(weekStartDate);
        monthYearEl.textContent = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' }).format(majorityDate);
    }
    const today = new Date(); today.setHours(0,0,0,0);
    const now = new Date();

    // Determinar índice del día activo para vista móvil ("Día")
    let todayIdxInWeek = -1;
    for (let k = 0; k < 7; k++) {
        const dCheck = new Date(weekStartDate);
        dCheck.setDate(weekStartDate.getDate() + k);
        if (dCheck.getTime() === today.getTime()) {
            todayIdxInWeek = k;
            break;
        }
    }
    if (adminWeeklyMobileDayIdx === null || adminWeeklyMobileDayIdx < 0 || adminWeeklyMobileDayIdx > 6) {
        adminWeeklyMobileDayIdx = (todayIdxInWeek !== -1) ? todayIdxInWeek : 0;
    }

    // Sincronizar botones Día / Semana y layout responsivo del grid
    const btnDayMode = document.getElementById('btnAdminMobileDayMode');
    const btnWeekMode = document.getElementById('btnAdminMobileWeekMode');
    const mobileStrip = document.getElementById('adminWeeklyMobileDayStrip');
    if (btnDayMode && btnWeekMode) {
        if (adminWeeklyMobileMode === 'day') {
            btnDayMode.className = 'px-2.5 py-1.5 rounded-lg bg-[#D11149] text-white transition-all shadow-2xs';
            btnWeekMode.className = 'px-2.5 py-1.5 rounded-lg text-slate-600 dark:text-slate-300 transition-all';
        } else {
            btnWeekMode.className = 'px-2.5 py-1.5 rounded-lg bg-[#D11149] text-white transition-all shadow-2xs';
            btnDayMode.className = 'px-2.5 py-1.5 rounded-lg text-slate-600 dark:text-slate-300 transition-all';
        }
    }
    // Verificar si adminWeeklyExpandedDay pertenece a la semana visible actual
    let expandedInCurrentWeek = false;
    if (adminWeeklyExpandedDay) {
        for (let k = 0; k < 7; k++) {
            const dCheckExp = new Date(weekStartDate);
            dCheckExp.setDate(weekStartDate.getDate() + k);
            if (toYYYYMMDD(dCheckExp) === adminWeeklyExpandedDay) {
                expandedInCurrentWeek = true;
                adminWeeklyMobileDayIdx = k;
                break;
            }
        }
        if (!expandedInCurrentWeek) adminWeeklyExpandedDay = null;
    }

    if (mobileStrip) {
        mobileStrip.innerHTML = '';
        if (adminWeeklyExpandedDay) {
            // Mostrar barra rápida de 7 días también en escritorio cuando un día está expandido
            mobileStrip.classList.remove('hidden', 'lg:hidden');
        } else if (adminWeeklyMobileMode === 'day') {
            mobileStrip.classList.remove('hidden');
            mobileStrip.classList.add('lg:hidden');
        } else {
            mobileStrip.classList.add('hidden', 'lg:hidden');
        }
    }
    if (adminWeeklyExpandedDay) {
        grid.className = 'grid grid-cols-1 gap-4 w-full';
    } else if (adminWeeklyMobileMode === 'week') {
        grid.className = 'grid grid-cols-7 gap-2 lg:gap-2.5 min-w-[780px] lg:min-w-0 w-full';
    } else {
        grid.className = 'grid grid-cols-1 lg:grid-cols-7 gap-2 lg:gap-2.5 w-full';
    }
    
    if (window.currentUserIsProfOnlyOwn && window.currentProfOnlyOwnName) {
        adminWeeklySelectedProf = window.currentProfOnlyOwnName;
        globalSelectedProfessional = window.currentProfOnlyOwnName;
    } else if (!adminWeeklySelectedProf) {
        adminWeeklySelectedProf = 'todos';
    }
    if (!adminWeeklySelectedService) {
        adminWeeklySelectedService = 'todos';
    }
    
    const isTodosProf = adminWeeklySelectedProf === 'todos' || !adminWeeklySelectedProf;
    const isTodosServ = adminWeeklySelectedService === 'todos' || !adminWeeklySelectedService;

    let selectedDuration = 30;
    let selectedCapacidad = 1;
    if (!isTodosServ) {
        selectedDuration = getServiceDuration(adminWeeklySelectedService, isTodosProf ? null : adminWeeklySelectedProf);
        const matchingService = services.find(s => String(s.nombre || '').trim().toLowerCase() === String(adminWeeklySelectedService).trim().toLowerCase() && (isTodosProf || s.profesional === adminWeeklySelectedProf || !adminWeeklySelectedProf));
        if (matchingService) {
            selectedCapacidad = parseInt(matchingService.capacidad || matchingService.cupo_maximo) || 1;
        }
    }
    
    let interval = 30;
    if (window.businessWebConfig && window.businessWebConfig.intervalo_turnos) {
        interval = window.businessWebConfig.intervalo_turnos === 'servicio' 
            ? (!isTodosServ ? selectedDuration : 30) 
            : (parseInt(window.businessWebConfig.intervalo_turnos) || 30);
    }
    if (isNaN(interval) || interval <= 0) interval = 30;

    for (let i = 0; i < 7; i++) {
        const date = new Date(weekStartDate); date.setDate(weekStartDate.getDate() + i);
        const dateString = toYYYYMMDD(date);
        const isPast = date < today;
        const isToday = date.getTime() === today.getTime();
        const dayName = new Intl.DateTimeFormat('es-ES', { weekday: 'short' }).format(date).toUpperCase();
        const isMultiSelected = isMultiSelectMode && selectedDates.includes(dateString);

        // Turnos del día filtrados por profesional (en negocios de 1 solo profesional siempre mostrar todos)
        const isSingleProfBusiness = (typeof getUniqueProfessionals === 'function' && getUniqueProfessionals().length <= 1);
        const dayApts = allAppointments.filter(a => {
            if (a.fecha !== dateString) return false;
            const st = String(a.estado || '').trim().toLowerCase();
            if (!st || st === 'eliminado' || st === 'cancelado' || st === 'rechazado' || window.isCalendarClassTurno(a)) return false;
            if (window.currentUserIsProfOnlyOwn && window.currentProfOnlyOwnName) {
                if (!a.profesional || !window.isSameProf(a.profesional, window.currentProfOnlyOwnName)) return false;
            } else if (!isSingleProfBusiness && !isTodosProf && a.profesional && adminWeeklySelectedProf) {
                if (!window.isSameProf(a.profesional, adminWeeklySelectedProf)) return false;
            }
            return true;
        });

        const dayAptsParsed = dayApts.map(a => {
            const rawHora = (a.hora || '00:00').substring(0, 5);
            const [ah, am] = rawHora.split(':').map(Number);
            const startMins = (isNaN(ah) ? 0 : ah) * 60 + (isNaN(am) ? 0 : am);
            const dur = parseInt(a.duracion_minutos || a.duracion || 30, 10) || 30;
            return {
                ...a,
                _rawHora: rawHora,
                _startMins: startMins,
                _dur: dur,
                _endMins: startMins + dur
            };
        });

        const realAptsCount = dayAptsParsed.filter(a => a.estado !== 'bloqueado').length;

        // Estilos de la columna de día (estética blanca y elegante)
        let colCardClass = 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 shadow-[0_4px_20px_-8px_rgba(15,23,42,0.06)] hover:shadow-[0_8px_26px_-10px_rgba(15,23,42,0.1)]';
        let headerBgClass = 'bg-white dark:bg-slate-800/80 border-slate-200/75 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50/80';
        let dayNameClass = 'text-slate-400 dark:text-slate-400 font-bold';
        let dateNumContent = '';

        if (isMultiSelected) {
            headerBgClass = 'bg-gradient-to-tr from-[#D11149] to-[#FC8712] border-transparent text-white shadow-md shadow-rose-500/25';
            dayNameClass = 'text-white/90 font-black';
            dateNumContent = `<div class="text-sm sm:text-base text-white font-black py-0.5">${date.getDate()}</div>`;
        } else if (isToday) {
            colCardClass = 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-[0_6px_24px_-8px_rgba(15,23,42,0.08)] ring-1 ring-primary/25';
            headerBgClass = 'bg-white dark:bg-slate-800 border-primary/25 dark:border-rose-800 text-slate-900 dark:text-slate-100';
            dayNameClass = 'text-primary font-extrabold';
            dateNumContent = `<div class="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-primary text-white font-bold flex items-center justify-center mx-auto text-xs sm:text-sm shadow-xs my-0.5">${date.getDate()}</div>`;
        } else if (isPast) {
            colCardClass = 'bg-white/85 dark:bg-slate-900/50 border-slate-200/60 dark:border-slate-800/60 opacity-85';
            headerBgClass = 'bg-slate-50/70 dark:bg-slate-800/60 border-slate-200/60 dark:border-slate-700/60 text-slate-500 dark:text-slate-400 hover:bg-slate-100/70';
            dayNameClass = 'text-slate-400 dark:text-slate-500 font-semibold';
            dateNumContent = `<div class="text-sm sm:text-base text-slate-500 dark:text-slate-300 font-bold py-0.5">${date.getDate()}</div>`;
        } else {
            dateNumContent = `<div class="text-sm sm:text-base text-slate-900 dark:text-slate-100 font-bold py-0.5">${date.getDate()}</div>`;
        }

        const isExpandedDay = (adminWeeklyExpandedDay === dateString);

        // Pill del día en la barra superior (móvil en modo Día, y también PC cuando hay un día expandido)
        if (mobileStrip && (adminWeeklyExpandedDay || adminWeeklyMobileMode === 'day')) {
            const isActiveStripDay = adminWeeklyExpandedDay ? isExpandedDay : (i === adminWeeklyMobileDayIdx);
            const stripBtn = document.createElement('button');
            stripBtn.type = 'button';
            stripBtn.className = `flex flex-col items-center justify-center py-2 px-1 rounded-xl border text-center transition-all cursor-pointer min-w-0 ${
                isActiveStripDay
                    ? 'bg-[#D11149] border-[#D11149] text-white shadow-sm'
                    : (isToday
                        ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-[#D11149] dark:text-rose-300 hover:bg-rose-100'
                        : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 hover:border-[#D11149]/50')
            }`;
            const badgeHtml = realAptsCount > 0
                ? `<span class="mt-0.5 text-[9px] font-black px-1.5 rounded-full leading-tight ${isActiveStripDay ? 'bg-white/25 text-white' : 'bg-sky-100 dark:bg-sky-900/60 text-sky-700 dark:text-sky-300'}">${realAptsCount}</span>`
                : `<span class="mt-0.5 w-1.5 h-1.5 rounded-full ${isActiveStripDay ? 'bg-white/60' : 'bg-transparent'}"></span>`;
            stripBtn.innerHTML = `
                <span class="text-[9px] sm:text-[10px] font-black uppercase tracking-wider leading-none ${isActiveStripDay ? 'text-white/90' : 'text-slate-400'}">${dayName.substring(0, 3)}</span>
                <span class="text-sm sm:text-base font-black leading-tight mt-0.5">${date.getDate()}</span>
                ${badgeHtml}
            `;
            const targetIdx = i;
            const targetDateStr = dateString;
            stripBtn.onclick = () => {
                adminWeeklyMobileDayIdx = targetIdx;
                if (adminWeeklyExpandedDay) {
                    adminWeeklyExpandedDay = targetDateStr;
                }
                renderAdminWeeklyGrid();
            };
            mobileStrip.appendChild(stripBtn);
        }

        // Si hay otro día expandido, no renderizamos las demás columnas en la grilla
        if (adminWeeklyExpandedDay && !isExpandedDay) {
            continue;
        }

        const col = document.createElement('div');
        const mobileColVisibility = (!isExpandedDay && adminWeeklyMobileMode === 'day' && i !== adminWeeklyMobileDayIdx) ? 'hidden lg:flex' : 'flex';
        col.className = isExpandedDay
            ? `w-full min-w-0 flex flex-col gap-4 p-4 sm:p-6 backdrop-blur-md rounded-2xl border transition-all duration-300 ${colCardClass}`
            : `w-full min-w-0 ${mobileColVisibility} flex-col gap-2 p-2 sm:p-2.5 backdrop-blur-md rounded-2xl border transition-all duration-300 ${colCardClass}`;

        const colHeader = document.createElement('div');
        
        let pastTag = '';
        if (isPast && !isMultiSelected) {
            pastTag = '<span class="inline-block text-[8px] font-bold tracking-widest px-1.5 py-0.2 rounded-full bg-slate-200/70 dark:bg-slate-700/70 text-slate-500 dark:text-slate-400 mb-0.5 uppercase">Pasado</span>';
        }

        let countPill = '';
        if (realAptsCount > 0) {
            countPill = `<span class="inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full ${isToday ? 'bg-rose-100 dark:bg-rose-950/60 text-[#D11149]' : 'bg-slate-200/70 dark:bg-slate-700 text-slate-700 dark:text-slate-300'} shadow-2xs">${realAptsCount} ${realAptsCount === 1 ? 'turno' : 'turnos'}</span>`;
        }

        if (isExpandedDay) {
            const fullDayTitle = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).format(date);
            colHeader.className = `py-3 px-4 rounded-2xl border transition-all duration-300 w-full shrink-0 flex items-center justify-between gap-3 flex-wrap ${headerBgClass}`;
            colHeader.innerHTML = `
                <div class="flex items-center gap-3 min-w-0">
                    <div class="text-left min-w-0">
                        <div class="flex items-center gap-2 flex-wrap">
                            <h3 class="text-base sm:text-xl font-extrabold capitalize text-slate-900 dark:text-white leading-tight">${fullDayTitle}</h3>
                            ${isToday ? '<span class="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-[#D11149] text-white">Hoy</span>' : ''}
                            ${pastTag}
                            ${countPill}
                        </div>
                        <p class="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5">Vista expandida del día · Hacé clic en cualquier horario para gestionar o agregar turnos.</p>
                    </div>
                </div>
                <button type="button" onclick="event.stopPropagation(); window.toggleAdminWeeklyExpandedDay(null)" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#D11149] hover:text-[#D11149] text-xs font-bold shadow-2xs transition-all cursor-pointer shrink-0">
                    <span class="material-symbols-outlined text-[16px]">close_fullscreen</span>
                    <span>Ver semana completa</span>
                </button>
            `;
        } else {
            colHeader.className = `group text-center py-2 px-1 rounded-xl border transition-all duration-300 cursor-pointer w-full shrink-0 flex flex-col items-center justify-center relative ${headerBgClass}`;
            colHeader.title = isMultiSelectMode ? 'Seleccionar día para bloquear' : 'Hacé clic para expandir este día';
            colHeader.innerHTML = `
                <span class="material-symbols-outlined text-[13px] text-slate-400 group-hover:text-[#D11149] absolute top-1.5 right-1.5 opacity-0 group-hover:opacity-100 transition-opacity">open_in_full</span>
                ${pastTag}<div class="text-[9px] sm:text-[10px] font-black tracking-wider uppercase ${dayNameClass}">${dayName}</div>${dateNumContent}${countPill ? `<div class="mt-0.5">${countPill}</div>` : ''}
            `;
            const targetDateStrClick = dateString;
            colHeader.onclick = () => {
                if (isMultiSelectMode) {
                    handleDayClick(new Date(date.getTime() + 12*60*60*1000));
                } else {
                    window.toggleAdminWeeklyExpandedDay(targetDateStrClick);
                }
            };
        }
        
        if (effectiveIsAdmin && window.isWorkingDay(date)) {
            colHeader.addEventListener('dragover', (e) => {
                e.preventDefault();
                colHeader.style.transform = 'scale(1.03)';
                colHeader.style.boxShadow = '0 0 0 2px var(--color-primario, #D11149)';
            });
            colHeader.addEventListener('dragleave', () => {
                colHeader.style.transform = '';
                colHeader.style.boxShadow = '';
            });
            colHeader.addEventListener('drop', (e) => {
                e.preventDefault();
                colHeader.style.transform = '';
                colHeader.style.boxShadow = '';
                const aptId = e.dataTransfer.getData('text/plain');
                if (aptId && typeof moveAppointmentToDate === 'function') moveAppointmentToDate(aptId, dateString);
            });
        }
        
        col.appendChild(colHeader);
        
        const slotsContainer = document.createElement('div');
        slotsContainer.className = isExpandedDay
            ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-start w-full'
            : 'flex flex-col gap-1.5 max-h-[500px] overflow-y-auto pr-0.5 custom-scrollbar w-full flex-1';
        
        const horasOcupadas = [...(cal_bookedSlots[dateString] || []), ...window.getBreakTimes(dateString)];
        const isGeneralBlock = horasOcupadas.includes('blocked_day');
        let isProfBlock = horasOcupadas.includes('blocked_day_prof');
        if (isTodosProf || adminWeeklySelectedProf === 'columnas' || adminWeeklySelectedProf === 'Cualquiera (Sin preferencia)') isProfBlock = false;
        
        if (!window.isWorkingDay(date) || isGeneralBlock || isProfBlock) {
            slotsContainer.innerHTML = `
                <div class="col-span-full flex flex-col items-center justify-center py-8 px-1 text-center h-full min-h-[160px] rounded-xl bg-slate-50/80 dark:bg-slate-800/30 border border-dashed border-slate-200/80 dark:border-slate-700/80 text-slate-400">
                    <span class="material-symbols-outlined text-[20px] text-slate-300 dark:text-slate-600 mb-1">event_busy</span>
                    <span class="text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500">${!window.isWorkingDay(date) ? 'Cerrado' : 'Día Bloqueado'}</span>
                </div>
            `;
        } else {
            const baseTimesForDay = generateTimeSlots(window.businessWebConfig?.hora_apertura, window.businessWebConfig?.hora_cierre, interval, dateString, isTodosProf ? null : adminWeeklySelectedProf);
            // Asegurar que TODOS los turnos existentes del día (incluyendo pendientes vencidos o de otros servicios/horarios)
            // siempre tengan su bloque visible en la grilla y nunca queden ocultos
            const mergedTimesSet = new Set(baseTimesForDay);
            dayAptsParsed.forEach(a => {
                if (a && a._rawHora && /^\d{2}:\d{2}$/.test(a._rawHora)) {
                    mergedTimesSet.add(a._rawHora);
                }
            });
            const availableTimesForDay = Array.from(mergedTimesSet).sort((a, b) => a.localeCompare(b));
            const renderedAptIds = new Set();
            
            availableTimesForDay.forEach((time, timeIdx) => {
                const hasExactAptAtTime = dayAptsParsed.some(a => a._rawHora === time);
                if (!hasExactAptAtTime && window.isTimeInBreak(time, dateString)) return;
                
                const [sh, sm] = time.split(':').map(Number);
                const slotStartMins = sh * 60 + sm;
                const nextTimeStr = availableTimesForDay[timeIdx + 1];
                let slotEndMins = slotStartMins + interval;
                if (nextTimeStr) {
                    const [nh, nm] = nextTimeStr.split(':').map(Number);
                    const nextMins = nh * 60 + nm;
                    if (nextMins > slotStartMins && nextMins < slotEndMins) {
                        slotEndMins = nextMins;
                    }
                }
                const slotDate = new Date(date.getFullYear(), date.getMonth(), date.getDate(), sh, sm, 0, 0);
                const isPastSlot = isPast || (isToday && slotDate.getTime() <= now.getTime());
                
                // 1. Turnos que inician en este horario (ordenados por quién reservó primero: created_at ASC, id ASC)
                const startingApts = dayAptsParsed
                    .filter(a => !renderedAptIds.has(String(a.id)) && (a._rawHora === time || (a._startMins >= slotStartMins && a._startMins < slotEndMins)))
                    .sort((a, b) => {
                        const ta = a.created_at ? new Date(String(a.created_at).replace(/-/g, '/')).getTime() : 0;
                        const tb = b.created_at ? new Date(String(b.created_at).replace(/-/g, '/')).getTime() : 0;
                        if (ta !== tb) return ta - tb;
                        return (parseInt(a.id, 10) || 0) - (parseInt(b.id, 10) || 0);
                    });
                startingApts.forEach(a => renderedAptIds.add(String(a.id)));
                
                // 2. Turnos en curso (iniciaron antes y continúan en este tramo)
                const ongoingApts = dayAptsParsed.filter(a => a._startMins < slotStartMins && a._endMins > slotStartMins);
                
                const slot = document.createElement('div');
                slot.setAttribute('data-slot-date', dateString);
                slot.setAttribute('data-slot-time', time);
                
                // SI HAY TURNOS QUE EMPIEZAN AQUÍ:
                if (startingApts.length > 0) {
                    const isAnyBlock = startingApts.every(a => a.estado === 'bloqueado');
                    const pendingInSlot = startingApts.filter(a => a.estado === 'pendiente');
                    const isAnyPend = pendingInSlot.length > 0;
                    const isExpiredPendingSlot = isPastSlot && isAnyPend && startingApts.every(a => a.estado === 'pendiente');
                    
                    let bgClass = isExpiredPendingSlot
                        ? 'bg-slate-100/95 dark:bg-slate-800/90 border-rose-300/90 dark:border-rose-800/70 text-slate-700 dark:text-slate-300'
                        : (isPastSlot 
                            ? 'bg-slate-100/90 dark:bg-slate-800/90 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300' 
                            : (isAnyBlock 
                                ? 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200' 
                                : (isAnyPend 
                                    ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200' 
                                    : 'bg-sky-50/90 dark:bg-sky-950/40 border-sky-300 dark:border-sky-800 text-sky-900 dark:text-sky-200')));

                    slot.className = `p-2.5 text-left rounded-xl border transition-all shadow-xs cursor-pointer hover:shadow-md hover:scale-[1.01] ${bgClass} w-full`;
                    const queueTriggerHtml = (effectiveIsAdmin && isAnyPend && !isPastSlot)
                        ? `<button type="button" onclick="event.stopPropagation(); window.openWeeklySlotQueuePanel('${dateString}', '${time}')" class="text-[9px] font-black px-1.5 py-0.5 rounded-md bg-amber-500 hover:bg-amber-600 text-white transition-colors cursor-pointer" title="Ver solicitudes pendientes por orden de llegada">${pendingInSlot.length > 1 ? `Cola (${pendingInSlot.length})` : 'Ver cola'}</button>`
                        : '';
                    slot.innerHTML = `<div class="font-extrabold text-[11px] mb-1 flex justify-between items-center gap-1"><span class="font-black">${time} hs</span>${queueTriggerHtml}</div>`;
                    
                    let pendOrderCounter = 0;
                    startingApts.forEach(apt => {
                        const isB = apt.estado === 'bloqueado';
                        const isP = apt.estado === 'pendiente';
                        const isExpiredPend = isP && isPastSlot;
                        if (isP) pendOrderCounter++;
                        const pendOrderBadge = (isP && pendingInSlot.length > 1)
                            ? `<span class="text-[8px] font-black px-1 py-0.2 rounded ${isExpiredPend ? 'bg-slate-400' : 'bg-amber-500'} text-white shrink-0">#${pendOrderCounter}</span>`
                            : '';
                        const isAttended = typeof window.isTurnoAsistido === 'function' ? window.isTurnoAsistido(apt) : (parseInt(apt.asistio) === 1 || apt.asistio === 'si' || apt.asistio === true || apt.estado === 'atendido');
                        const isNoAsistio = parseInt(apt.no_asistio) === 1 || apt.no_asistio === 'si' || apt.no_asistio === true;
                        const clientName = apt.cliente_nombre || (apt.nombre + ' ' + (apt.apellido || '')) || (isB ? 'Bloqueo Manual' : 'Sin Nombre');

                        let badgePill = isB
                            ? '<span class="text-[8px] font-black uppercase px-1.5 py-0.2 rounded-md bg-rose-200 dark:bg-rose-900 text-rose-900 dark:text-rose-200 shrink-0">🚫 Bloqueo</span>'
                            : (isAttended
                                ? '<span class="text-[8px] font-black uppercase px-1.5 py-0.2 rounded-md bg-emerald-200 dark:bg-emerald-900 text-emerald-900 dark:text-emerald-200 shrink-0">✓ Asistió</span>'
                                : (isNoAsistio
                                    ? '<span class="text-[8px] font-black uppercase px-1.5 py-0.2 rounded-md bg-rose-200 dark:bg-rose-900 text-rose-900 dark:text-rose-200 shrink-0">✕ No Asistió</span>'
                                    : (isExpiredPend
                                        ? '<span class="text-[8px] font-black uppercase px-1.5 py-0.2 rounded-md bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800 shrink-0">⌛ Vencido</span>'
                                        : (isP
                                            ? '<span class="text-[8px] font-black uppercase px-1.5 py-0.2 rounded-md bg-amber-200 dark:bg-amber-900 text-amber-900 dark:text-amber-200 shrink-0">⏳ Pendiente</span>'
                                            : '<span class="text-[8px] font-black uppercase px-1.5 py-0.2 rounded-md bg-sky-200 dark:bg-sky-900 text-sky-900 dark:text-sky-200 shrink-0">✅ Reservado</span>'))));

                        const divApt = document.createElement('div');
                        divApt.id = 'turno-' + apt.id;
                        divApt.setAttribute('data-turno-id', apt.id);
                        divApt.className = "pt-1 mt-1 border-t border-black/10 dark:border-white/10 hover:opacity-90 transition-all rounded-lg";
                        
                        if (effectiveIsAdmin && !isB) {
                            divApt.draggable = true;
                            divApt.title = isExpiredPend ? "Turno pendiente vencido sin confirmar. Haz clic para ver detalles o enviarlo a papelera." : "Haz clic para editar, cobrar, marcar asistencia o cancelar turno";
                            divApt.addEventListener('dragstart', (e) => {
                                e.stopPropagation();
                                e.dataTransfer.setData('text/plain', apt.id);
                                setTimeout(() => divApt.classList.add('opacity-50'), 0);
                            });
                            divApt.addEventListener('dragend', () => { divApt.classList.remove('opacity-50'); });
                        }

                        const profBadge = (isTodosProf && apt.profesional) ? `<span class="text-[8px] font-bold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-1 py-0.2 rounded border border-slate-200 dark:border-slate-700 ml-1">👤 ${apt.profesional}</span>` : '';
                        const durText = apt._dur ? `<span class="text-[8px] opacity-75 font-semibold">(${apt._dur}m)</span>` : '';
                        
                        const quickPendingActions = (effectiveIsAdmin && isP && !isB)
                            ? (isExpiredPend
                                ? `
                                    <div class="flex items-center gap-1 mt-1.5 pt-1 border-t border-rose-200/70 dark:border-rose-800/50">
                                        <button type="button" onclick="event.stopPropagation(); window.cancelarTurnoAdmin('${apt.id}')" class="w-full bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/60 dark:hover:bg-rose-900/80 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800 text-[9px] sm:text-[10px] font-extrabold py-1 px-2 rounded-lg transition-colors flex items-center justify-center gap-1 cursor-pointer" title="Enviar turno vencido a la papelera">
                                            <span class="material-symbols-outlined text-[12px]">delete_outline</span> Enviar a papelera
                                        </button>
                                    </div>
                                `
                                : `
                                    <div class="flex items-center gap-1 mt-1.5 pt-1 border-t border-amber-300/60 dark:border-amber-700/50">
                                        <button type="button" onclick="event.stopPropagation(); window.confirmarTurnoAdmin('${apt.id}')" class="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[9px] sm:text-[10px] font-extrabold py-1 px-1.5 rounded-lg transition-colors flex items-center justify-center gap-0.5 shadow-2xs cursor-pointer" title="Confirmar turno">
                                            <span class="material-symbols-outlined text-[12px]">check_circle</span> Confirmar
                                        </button>
                                        <button type="button" onclick="event.stopPropagation(); window.cancelarTurnoAdmin('${apt.id}')" class="bg-rose-100 hover:bg-rose-200 dark:bg-rose-950/60 dark:hover:bg-rose-900/80 text-rose-700 dark:text-rose-300 text-[9px] sm:text-[10px] font-extrabold py-1 px-1.5 rounded-lg transition-colors flex items-center justify-center cursor-pointer" title="Cancelar / Rechazar turno">
                                            <span class="material-symbols-outlined text-[12px]">close</span>
                                        </button>
                                    </div>
                                `)
                            : '';

                        divApt.innerHTML = `
                            <div class="font-black text-[10px] leading-tight flex items-center justify-between gap-1" title="${escapeHtml(clientName)}">
                                <span class="truncate inline-flex items-center gap-1">${pendOrderBadge}<span class="truncate">${escapeHtml(clientName)}</span></span> 
                                ${badgePill}
                            </div>
                            <div class="truncate text-[9px] opacity-85 mt-0.5 flex items-center gap-1">
                                <span class="truncate">${escapeHtml(apt.servicio || (isB ? 'Horario bloqueado' : 'Servicio'))}</span>
                                ${durText}
                                ${profBadge}
                            </div>
                            ${quickPendingActions}
                        `;

                        divApt.onclick = (e) => {
                            e.stopPropagation();
                            if (typeof window.openEditTurnoModal === 'function') {
                                window.openEditTurnoModal(apt.id);
                            }
                        };
                        slot.appendChild(divApt);
                    });

                    // Si hay capacidad disponible adicional o profesionales libres, permitir agregar otro turno
                    const baseOcupadas = cal_bookedSlots[dateString] || [];
                    const isExtraAvailable = !isPastSlot && isSlotAvailableForDuration(dateString, time, selectedDuration, selectedCapacidad, baseOcupadas, false, slotDate);
                    if (isExtraAvailable) {
                        const addMoreBtn = document.createElement('button');
                        addMoreBtn.className = "w-full text-center text-[9px] font-extrabold text-emerald-700 dark:text-emerald-300 hover:text-emerald-900 bg-emerald-100/70 hover:bg-emerald-200/80 dark:bg-emerald-950/40 py-1 rounded-lg mt-1.5 transition-colors flex items-center justify-center gap-1 border border-emerald-300/60 cursor-pointer";
                        addMoreBtn.innerHTML = `<span class="material-symbols-outlined text-[12px]">add</span> Agregar otro`;
                        addMoreBtn.onclick = (e) => {
                            e.stopPropagation();
                            cal_selectedDate = date;
                            globalSelectedProfessional = isTodosProf ? '' : adminWeeklySelectedProf;
                            openManualTurnoModal(time);
                            setTimeout(() => {
                                const servSelect = document.getElementById('manualServicio');
                                if (servSelect && !isTodosServ) servSelect.value = adminWeeklySelectedService;
                                const profSelect = document.getElementById('manualProfesional');
                                if (profSelect && !isTodosProf) profSelect.value = adminWeeklySelectedProf;
                            }, 100);
                        };
                        slot.appendChild(addMoreBtn);
                    }
                } 
                // SI ESTÁ CUBIERTO POR UN TURNO EN CURSO
                else if (ongoingApts.length > 0) {
                    const firstOngoing = ongoingApts[0];
                    const ongoingClient = firstOngoing.cliente_nombre || (firstOngoing.nombre + ' ' + (firstOngoing.apellido || '')) || 'Turno';
                    
                    slot.className = 'py-1 px-2 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 text-[10px] text-slate-500 dark:text-slate-400 flex items-center justify-between cursor-pointer hover:bg-slate-200/80 hover:text-slate-800 transition-all shadow-2xs';
                    slot.title = `Turno en curso iniciado a las ${firstOngoing._rawHora} hs. Haz clic para ver detalles.`;
                    slot.innerHTML = `
                        <span class="font-extrabold text-[10px] text-slate-700 dark:text-slate-300">${time}</span>
                        <span class="truncate ml-1 font-semibold text-[9px] max-w-[85px]">↳ ${escapeHtml(ongoingClient)}</span>
                        <span class="text-[8px] font-black uppercase px-1 py-0.2 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 shrink-0">Ocupado</span>
                    `;
                    slot.onclick = () => {
                        if (typeof window.openEditTurnoModal === 'function') {
                            window.openEditTurnoModal(firstOngoing.id);
                        }
                    };
                }
                // SI ES UN HORARIO PASADO (Sin turnos)
                else if (isPastSlot) {
                    slot.className = 'py-1.5 px-2 rounded-xl border border-slate-200/60 dark:border-slate-800/60 bg-slate-100/40 dark:bg-slate-900/40 text-slate-400 dark:text-slate-500 text-center text-[10px] sm:text-xs font-semibold flex items-center justify-between cursor-pointer hover:bg-slate-200/60 hover:text-slate-700 transition-colors shadow-2xs';
                    slot.title = 'Horario libre pasado. Haz clic si deseas registrar un turno histórico.';
                    slot.innerHTML = `
                        <span class="font-bold">${time}</span>
                        <span class="text-[8px] uppercase tracking-wider font-extrabold text-slate-400 dark:text-slate-500">Pasado</span>
                    `;
                    slot.onclick = () => {
                        cal_selectedDate = date;
                        globalSelectedProfessional = isTodosProf ? '' : adminWeeklySelectedProf;
                        openManualTurnoModal(time);
                        setTimeout(() => {
                            const servSelect = document.getElementById('manualServicio');
                            if (servSelect && !isTodosServ) servSelect.value = adminWeeklySelectedService;
                            const profSelect = document.getElementById('manualProfesional');
                            if (profSelect && !isTodosProf) profSelect.value = adminWeeklySelectedProf;
                        }, 100);
                    };
                }
                // SI ES UN HORARIO FUTURO (O de hoy más tarde)
                else {
                    const baseOcupadas = cal_bookedSlots[dateString] || [];
                    const isAvailable = isSlotAvailableForDuration(dateString, time, selectedDuration, selectedCapacidad, baseOcupadas, false, slotDate);
                    
                    if (isAvailable) {
                        slot.className = 'py-1.5 px-2 rounded-xl border border-emerald-300/80 dark:border-emerald-700/60 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-center text-[10px] sm:text-xs font-black hover:bg-emerald-100 dark:hover:bg-emerald-900/60 hover:scale-[1.02] hover:shadow-xs transition-all cursor-pointer flex items-center justify-between group shadow-2xs';
                        slot.title = 'Horario disponible. Haz clic para agendar un turno.';
                        slot.innerHTML = `
                            <span class="font-extrabold text-slate-800 dark:text-slate-100 group-hover:text-emerald-700 transition-colors">${time}</span>
                            <span class="inline-flex items-center gap-0.5 text-[9px] font-bold bg-emerald-200/70 dark:bg-emerald-800/70 text-emerald-900 dark:text-emerald-200 px-1.5 py-0.2 rounded-md group-hover:bg-emerald-300/80 shadow-2xs transition-colors">+ Libre</span>
                        `;
                        slot.onclick = () => {
                            cal_selectedDate = date;
                            globalSelectedProfessional = isTodosProf ? '' : adminWeeklySelectedProf;
                            openManualTurnoModal(time);
                            setTimeout(() => {
                                const servSelect = document.getElementById('manualServicio');
                                if (servSelect && !isTodosServ) servSelect.value = adminWeeklySelectedService;
                                const profSelect = document.getElementById('manualProfesional');
                                if (profSelect && !isTodosProf) profSelect.value = adminWeeklySelectedProf;
                            }, 100);
                        };
                        
                        if (effectiveIsAdmin) {
                            slot.addEventListener('dragover', (e) => {
                                e.preventDefault();
                                slot.classList.add('border-primary', 'border-dashed');
                            });
                            slot.addEventListener('dragleave', () => {
                                slot.classList.remove('border-primary', 'border-dashed');
                            });
                            slot.addEventListener('drop', (e) => {
                                e.preventDefault();
                                slot.classList.remove('border-primary', 'border-dashed');
                                const aptId = e.dataTransfer.getData('text/plain');
                                if (aptId && typeof moveAppointmentToDate === 'function') moveAppointmentToDate(aptId, dateString, time);
                            });
                        }
                    } else {
                        const isTimeBlocked = baseOcupadas.includes(time);
                        slot.className = 'py-1.5 px-2 rounded-xl border border-slate-200/60 dark:border-slate-800/60 bg-slate-100/50 dark:bg-slate-900/50 text-slate-400 text-center text-[10px] font-semibold flex items-center justify-between cursor-not-allowed shadow-2xs';
                        slot.innerHTML = `
                            <span>${time}</span>
                            <span class="text-[8px] uppercase tracking-wider font-extrabold ${isTimeBlocked ? 'text-rose-500' : 'text-slate-400'}">${isTimeBlocked ? 'Bloqueado' : 'Sin cupo'}</span>
                        `;
                    }
                }
                slotsContainer.appendChild(slot);
            });
            
            if (availableTimesForDay.length === 0) {
                slotsContainer.innerHTML = `<div class="text-center p-4 text-xs font-bold text-slate-400 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">Sin horarios disponibles</div>`;
            }
        }
        
        col.appendChild(slotsContainer);
        grid.appendChild(col);
    }
}

function resetWizard() {
    weeklySelectedService = null;
    weeklySelectedProf = null;
    cal2_selectedDate = null;
    cal2_selectedTime = null;
    weekStartDate = window.getStartOfWeek(new Date());
    
    const mainContent = document.getElementById('mainContent');
    if (mainContent) mainContent.classList.add('hidden');
    
    const step2Modal = document.getElementById('step2Modal');
    if (step2Modal) step2Modal.classList.add('hidden');
    
    const step1Modal = document.getElementById('step1Modal');
    if (step1Modal) step1Modal.classList.remove('hidden');
    
    const wizardOverlay = document.getElementById('wizardOverlay');
    if (wizardOverlay) wizardOverlay.classList.remove('hidden');
    if (typeof window.updateWizardStepper === 'function') window.updateWizardStepper(1);
}

function cal_fetchBookedTimesWeekly() {
    let url = negocioSlug ? `backend/obtener_turnos_ocupados.php?n=${negocioSlug}` : `backend/obtener_turnos_ocupados.php`;
    if (globalSelectedProfessional && globalSelectedProfessional !== 'Cualquiera (Sin preferencia)' && globalSelectedProfessional !== 'columnas') url += (url.includes('?') ? '&' : '?') + `p=${encodeURIComponent(globalSelectedProfessional)}`;

    fetch(url).then(res => res.json()).then(data => {
        cal_bookedSlots = data;
        if (data && data._config) {
            window.businessWebConfig = Object.assign(window.businessWebConfig || {}, data._config);
        }
        renderWeeklyCalendar();
        findNextAvailableSlot();

        const gl = document.getElementById('globalLoader');
        if (gl) {
            gl.classList.add('opacity-0');
            setTimeout(() => gl.classList.add('hidden'), 150);
        }
    }).catch(err => {
        console.error('Error:', err);
        const gl = document.getElementById('globalLoader');
        if (gl) {
            gl.classList.add('opacity-0');
            setTimeout(() => gl.classList.add('hidden'), 150);
        }
    });
}

window.goToWeeklyToday = function() {
    const now = new Date();
    const todayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    weekStartDate = window.getStartOfWeek(todayDate);
    const effectiveIsAdminWeekly = isAdmin && !isPreviewMode;
    if (effectiveIsAdminWeekly || window.isWorkingDay(todayDate)) {
        selectWeeklyDate(todayDate);
    } else {
        renderWeeklyCalendar();
        if (typeof showToast === 'function') {
            showToast('Hoy el establecimiento está cerrado. Elegí otro día habilitado.', 'info');
        }
    }
};

function renderWeeklyCalendar() {
    const monthYearEl = document.getElementById('weekMonthYear');
    if (!monthYearEl) return;

    weekStartDate = window.getStartOfWeek(weekStartDate);

    const majorityDate = window.getWeekMajorityMonthDate(weekStartDate);
    const weeklyYearBadge = document.getElementById('iosWeeklyYearBadge');
    if (weeklyYearBadge) {
        weeklyYearBadge.textContent = String(majorityDate.getFullYear());
        monthYearEl.textContent = new Intl.DateTimeFormat('es-ES', { month: 'long' }).format(majorityDate);
    } else {
        monthYearEl.textContent = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' }).format(majorityDate);
    }
    
    const calendarDays = document.getElementById('weeklyCalendarDays');
    calendarDays.innerHTML = '';
    const today = new Date();
    today.setHours(0,0,0,0);

    const activeSvcWeekly = typeof window.getActiveCalendarServiceObj === 'function' ? window.getActiveCalendarServiceObj() : null;
    let hasWeeklySvcCustomSchedule = false;
    if (activeSvcWeekly && activeSvcWeekly.horarios_especificos_json) {
        try {
            const parsedSpecW = typeof activeSvcWeekly.horarios_especificos_json === 'string'
                ? JSON.parse(activeSvcWeekly.horarios_especificos_json)
                : activeSvcWeekly.horarios_especificos_json;
            hasWeeklySvcCustomSchedule = Boolean(parsedSpecW && typeof parsedSpecW === 'object' && Object.keys(parsedSpecW).length > 0);
        } catch (e) {}
    }

    let weeklyLegendEl = document.getElementById('weeklyServiceScheduleLegend');
    if (hasWeeklySvcCustomSchedule && activeSvcWeekly && calendarDays.parentElement) {
        if (!weeklyLegendEl) {
            weeklyLegendEl = document.createElement('div');
            weeklyLegendEl.id = 'weeklyServiceScheduleLegend';
            calendarDays.parentElement.insertAdjacentElement('afterend', weeklyLegendEl);
        }
        const safeSvcW = typeof escapeHtml === 'function' ? escapeHtml(activeSvcWeekly.nombre || '') : (activeSvcWeekly.nombre || '');
        weeklyLegendEl.className = 'mt-3 px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-200 text-center flex-wrap w-full max-w-full';
        weeklyLegendEl.innerHTML = `
            <span class="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0 animate-pulse"></span>
            <span class="break-words leading-snug">Días resaltados en verde: disponibles para <strong class="font-extrabold">${safeSvcW}</strong></span>
        `;
    } else if (weeklyLegendEl) {
        weeklyLegendEl.remove();
    }

    const dayFormatter = new Intl.DateTimeFormat('es-ES', { weekday: 'short' });
    const selectedTimeValue = cal2_selectedDate ? cal2_selectedDate.getTime() : null;
    const ignoreProfBlock = !globalSelectedProfessional || globalSelectedProfessional === 'columnas' || globalSelectedProfessional === 'Cualquiera (Sin preferencia)';
    const fragment = document.createDocumentFragment();

    for (let i = 0; i < 7; i++) {
        const date = new Date(weekStartDate);
        date.setDate(weekStartDate.getDate() + i);
        
        const isPast = date < today;
        const dateString = toYYYYMMDD(date);
        const isGeneralBlock = cal_bookedSlots[dateString] && cal_bookedSlots[dateString].includes('blocked_day');
        let isProfBlock = cal_bookedSlots[dateString] && cal_bookedSlots[dateString].includes('blocked_day_prof');
        if (ignoreProfBlock) isProfBlock = false;
        
        const isDayBlocked = isGeneralBlock || isProfBlock;
        const isNotWorkingDay = !window.isWorkingDay(date);
        const isClosedDay = isNotWorkingDay;
        let hasAvailableSlots = (!isPast && !isNotWorkingDay && !isDayBlocked) ? checkDayHasAvailableSlots(date) : false;
        const visuallyDisabled = isPast || isDayBlocked || isClosedDay || (!hasAvailableSlots && !isPast && !isClosedDay);
        
        const isToday = date.getTime() === today.getTime();
        const isSelected = selectedTimeValue === date.getTime();
        
        const dayDiv = document.createElement('div');
        const dayName = dayFormatter.format(date).substring(0,3).toUpperCase();
        
        let bgClass = '', textClass = '', borderClass = 'border-slate-200/75 dark:border-slate-800/80';

        if (visuallyDisabled) {
            bgClass = 'bg-slate-50/50 dark:bg-slate-900/30';
            textClass = 'text-slate-300 dark:text-slate-600';
            borderClass = 'border-slate-100 dark:border-slate-800/50';
        } else if (hasWeeklySvcCustomSchedule) {
            bgClass = 'bg-emerald-50/75 dark:bg-emerald-950/35 hover:bg-emerald-50 hover:border-emerald-400';
            textClass = 'text-emerald-900 dark:text-emerald-200';
            borderClass = 'border-emerald-200/90 dark:border-emerald-700/60';
        } else {
            bgClass = 'bg-white dark:bg-slate-800/60 hover:bg-slate-50/90 dark:hover:bg-slate-800 hover:border-slate-300';
            textClass = 'text-slate-800 dark:text-slate-100';
            borderClass = 'border-slate-200/80 dark:border-slate-700/70';
        }

        let dateNumberHtml = '';
        if (isSelected) {
            const accentVar = isToday ? 'var(--color-primario, #D11149)' : 'var(--color-secundario, #fc8712)';
            bgClass = 'selected z-10';
            borderClass = '';
            dayDiv.style.background = `color-mix(in srgb, ${accentVar} 9%, #ffffff)`;
            dayDiv.style.borderColor = accentVar;
            dateNumberHtml = `<span class="cal-day-number w-8 h-8 sm:w-9 sm:h-9 rounded-full inline-flex items-center justify-center text-sm sm:text-base font-extrabold leading-none" style="background-color: ${accentVar}; color: #ffffff !important; box-shadow: 0 4px 10px -2px color-mix(in srgb, ${accentVar} 45%, transparent);">${date.getDate()}</span>`;
        } else if (isToday && !visuallyDisabled) {
            bgClass = 'bg-white dark:bg-slate-800/70 hover:bg-slate-50';
            borderClass = 'border-slate-200/90 dark:border-slate-700';
            dateNumberHtml = `<span class="w-8 h-8 sm:w-9 sm:h-9 rounded-full inline-flex items-center justify-center text-sm sm:text-base font-extrabold leading-none" style="background-color: var(--color-primario, #D11149); color: #ffffff !important;">${date.getDate()}</span>`;
        } else if (isToday && isClosedDay) {
            dateNumberHtml = `<span class="w-8 h-8 sm:w-9 sm:h-9 rounded-full inline-flex items-center justify-center text-sm sm:text-base font-extrabold leading-none opacity-65" style="background-color: var(--color-primario, #D11149); color: #ffffff !important;">${date.getDate()}</span><span class="text-[8px] font-bold uppercase text-rose-500 leading-none">${hasWeeklySvcCustomSchedule ? 'Sin disp.' : 'Cerrado'}</span>`;
        } else {
            dateNumberHtml = `<span class="w-8 h-8 sm:w-9 sm:h-9 rounded-full inline-flex items-center justify-center text-sm sm:text-base font-bold leading-none ${textClass}">${date.getDate()}</span>`;
        }

        dayDiv.className = `flex flex-col items-center justify-center gap-1.5 py-2.5 px-1 sm:py-3 sm:px-2 rounded-xl border ${borderClass} ${bgClass} w-full min-w-0 transition-all duration-200 relative overflow-hidden`;
        
        const effectiveIsAdmin = isAdmin && !isPreviewMode;
        const isClientPastOrBlocked = !effectiveIsAdmin && (isPast || isClosedDay || isDayBlocked);
        
        if (isClosedDay || isClientPastOrBlocked) {
            dayDiv.classList.add('disabled', 'cursor-not-allowed', 'pointer-events-none', 'select-none');
            dayDiv.title = isPast ? 'Día anterior no disponible' : (isClosedDay ? 'Establecimiento cerrado' : 'Sin cupos disponibles');
        } else {
            dayDiv.classList.add('cursor-pointer');
            const currentIterDate = new Date(date);
            dayDiv.addEventListener('click', () => selectWeeklyDate(currentIterDate));
            if (isPast) dayDiv.title = 'Día pasado (Click para ver horarios)';
            else if (visuallyDisabled) dayDiv.title = 'Sin cupos disponibles (Click para ver horarios)';
        }
        
        const activeDot = !visuallyDisabled
            ? `<span class="w-1.5 h-1.5 rounded-full ${isSelected ? '' : 'bg-emerald-500'}" ${isSelected ? `style="background-color: ${isToday ? 'var(--color-primario, #D11149)' : 'var(--color-secundario, #fc8712)'};"` : ''}></span>`
            : '<span class="w-1.5 h-1.5 rounded-full bg-transparent"></span>';
        const dayNameColor = isToday ? 'text-[var(--color-primario,#D11149)] font-extrabold' : (isSelected ? 'text-slate-700 dark:text-slate-200 font-extrabold' : 'text-slate-400 dark:text-slate-400 font-bold');
        
        dayDiv.innerHTML = `<span class="text-[10px] sm:text-[11px] tracking-wider uppercase ${dayNameColor}">${dayName}</span>${dateNumberHtml}${activeDot}`;
        fragment.appendChild(dayDiv);
    }
    calendarDays.appendChild(fragment);
    
    const prevWeekBtn = document.getElementById('prevWeek');
    const effectiveIsAdminWeekly = isAdmin && !isPreviewMode;
    if (prevWeekBtn) {
        if (!effectiveIsAdminWeekly) {
            const currentStartOfWeek = window.getStartOfWeek(new Date());
            if (weekStartDate <= currentStartOfWeek) {
                prevWeekBtn.classList.add('opacity-30', 'cursor-not-allowed', 'pointer-events-none');
                prevWeekBtn.disabled = true;
            } else {
                prevWeekBtn.classList.remove('opacity-30', 'cursor-not-allowed', 'pointer-events-none');
                prevWeekBtn.disabled = false;
            }
        } else {
            prevWeekBtn.classList.remove('opacity-30', 'cursor-not-allowed', 'pointer-events-none');
            prevWeekBtn.disabled = false;
        }
    }

    // Llamar a la función para configurar las flechas de navegación
    setupWeeklyScrollArrows();
}

function setupWeeklyScrollArrows() {
    const calendarDays = document.getElementById('weeklyCalendarDays');
    if (!calendarDays) return;

    // Si las flechas ya existen, solo actualizamos su visibilidad y salimos
    if (document.getElementById('scrollWeeklyLeft')) {
        updateWeeklyScrollArrows();
        return;
    }

    const wrapper = calendarDays.parentElement;
    wrapper.classList.add('relative');

    const btnLeft = document.createElement('button');
    btnLeft.id = 'scrollWeeklyLeft';
    btnLeft.className = 'absolute left-0 top-1/2 -translate-y-1/2 -ml-2 sm:-ml-4 z-10 bg-white shadow-lg rounded-full w-8 h-8 flex items-center justify-center text-primary border border-slate-200 hover:bg-slate-50 transition-colors hidden';
    btnLeft.innerHTML = '<span class="material-symbols-outlined text-[20px]">chevron_left</span>';
    btnLeft.onclick = (e) => { e.preventDefault(); calendarDays.scrollBy({ left: -150, behavior: 'smooth' }); };

    const btnRight = document.createElement('button');
    btnRight.id = 'scrollWeeklyRight';
    btnRight.className = 'absolute right-0 top-1/2 -translate-y-1/2 -mr-2 sm:-mr-4 z-10 bg-white shadow-lg rounded-full w-8 h-8 flex items-center justify-center text-primary border border-slate-200 hover:bg-slate-50 transition-colors hidden';
    btnRight.innerHTML = '<span class="material-symbols-outlined text-[20px]">chevron_right</span>';
    btnRight.onclick = (e) => { e.preventDefault(); calendarDays.scrollBy({ left: 150, behavior: 'smooth' }); };

    wrapper.appendChild(btnLeft);
    wrapper.appendChild(btnRight);

    calendarDays.addEventListener('scroll', updateWeeklyScrollArrows);
    window.addEventListener('resize', updateWeeklyScrollArrows);
    
    // Le damos un pequeño tiempo para asegurar que el navegador ya dibujó el contenedor antes de calcular el ancho
    setTimeout(updateWeeklyScrollArrows, 150);
}

function updateWeeklyScrollArrows() {
    const btnLeft = document.getElementById('scrollWeeklyLeft');
    const btnRight = document.getElementById('scrollWeeklyRight');
    if (btnLeft) btnLeft.style.display = 'none';
    if (btnRight) btnRight.style.display = 'none';
}

function checkDayHasAvailableSlots(date) {
    const sName = weeklySelectedService;
    let selectedDuration = getServiceDuration(sName, globalSelectedProfessional);
    let selectedCapacidad = 1;
    const matchingService = services.find(s => String(s.nombre || '').trim().toLowerCase() === String(sName || '').trim().toLowerCase());
    if (matchingService) {
        selectedCapacidad = parseInt(matchingService.capacidad || matchingService.cupo_maximo) || 1;
        if (matchingService.duracion || matchingService.duracion_minutos) {
            selectedDuration = parseInt(matchingService.duracion || matchingService.duracion_minutos) || 30;
        }
    }
    
    let interval = 30;
    if (window.businessWebConfig && window.businessWebConfig.intervalo_turnos) {
        if (window.businessWebConfig.intervalo_turnos === 'servicio') {
            interval = selectedDuration;
        } else {
            interval = parseInt(window.businessWebConfig.intervalo_turnos) || 30;
        }
    }
    const dayStr1 = toYYYYMMDD(date);
    const availableTimes1 = generateTimeSlots(null, null, interval, dayStr1, globalSelectedProfessional);

    const now = new Date();
    const isToday = date.getTime() === new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const baseOcupadas = cal_bookedSlots[dayStr1] || [];

    for (let i = 0; i < availableTimes1.length; i++) {
        const time = availableTimes1[i];
        if (window.isTimeInBreak(time, dayStr1)) continue;
        const slotDate = new Date(date.getFullYear(), date.getMonth(), date.getDate(), ...time.split(':').map(Number), 0, 0);
        if (isSlotAvailableForDuration(dayStr1, time, selectedDuration, selectedCapacidad, baseOcupadas, isToday, slotDate)) {
            return true;
        }
    }
    return false;
}

function selectWeeklyDate(date, preserveSelected = false) {
    cal2_selectedDate = date;
    document.getElementById('selectedDateLabel').textContent = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).format(date);
    document.getElementById('weeklyFecha').value = toYYYYMMDD(date);
    renderWeeklyCalendar();
    
    const container = document.getElementById('weeklyTimeSlots');
    container.innerHTML = '';
    const prevWeeklyTime = preserveSelected ? cal2_selectedTime : null;
    let preservedMatchFound2 = false;
    document.getElementById('weeklyHora').value = '';
    cal2_selectedTime = null;
    
    const sName = weeklySelectedService;
    let selectedDuration = getServiceDuration(sName, globalSelectedProfessional);
    let selectedCapacidad = 1;
    const matchingService = services.find(s => String(s.nombre || '').trim().toLowerCase() === String(sName || '').trim().toLowerCase());
    if (matchingService) {
        selectedCapacidad = parseInt(matchingService.capacidad || matchingService.cupo_maximo) || 1;
        if (matchingService.duracion || matchingService.duracion_minutos) {
            selectedDuration = parseInt(matchingService.duracion || matchingService.duracion_minutos) || 30;
        }
    }
    
    let interval = 30;
    if (window.businessWebConfig && window.businessWebConfig.intervalo_turnos) {
        if (window.businessWebConfig.intervalo_turnos === 'servicio') {
            interval = selectedDuration;
        } else {
            interval = parseInt(window.businessWebConfig.intervalo_turnos) || 30;
        }
    }
    const dayStr2 = toYYYYMMDD(date);
    generateTimeSlots(null, null, interval, dayStr2, globalSelectedProfessional);

    let slotsGenerated = 0;
    let firstAvailableTime = null;
    const now = new Date();
    const todayZero = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const selectedDateObj = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const isToday = selectedDateObj.getTime() === todayZero.getTime();
    const isPastDay = selectedDateObj.getTime() < todayZero.getTime();
    const baseOcupadas = cal_bookedSlots[toYYYYMMDD(date)] || [];

    cal_availableTimes.forEach((time) => {
        if (window.isTimeInBreak(time, dayStr2)) return;
        const slotDate = new Date(date.getFullYear(), date.getMonth(), date.getDate(), ...time.split(':').map(Number), 0, 0);
        
        const slotStatus = getSlotStatus(toYYYYMMDD(date), time, selectedDuration, selectedCapacidad, baseOcupadas, isToday, slotDate, isPastDay);
        const isAvailable = slotStatus.available;
        slotsGenerated++;

        const slot = document.createElement('div');

        if (isAvailable) {
            if (!firstAvailableTime) firstAvailableTime = time;
            let spotsText = '';
            
            const isThisSelected = (prevWeeklyTime && time === prevWeeklyTime);
            if (isThisSelected) {
                cal2_selectedTime = time;
                document.getElementById('weeklyHora').value = time;
                preservedMatchFound2 = true;
            }

            slot.innerHTML = `<div class="flex items-center justify-center w-full min-w-0"><span class="whitespace-nowrap font-semibold text-xs sm:text-sm tracking-tight leading-tight">${time}&nbsp;hs</span></div>${spotsText}`;
            slot.className = `time-slot flex flex-col justify-center items-center bg-slate-50/70 dark:bg-slate-800/80 py-2.5 sm:py-3 px-2.5 sm:px-3 rounded-xl text-xs sm:text-sm font-semibold border ${isThisSelected ? 'selected border-primary' : 'border-slate-200/90 dark:border-slate-700'} text-slate-800 dark:text-slate-100 hover:bg-white hover:border-primary/70 hover:text-primary dark:hover:bg-slate-800 cursor-pointer transition-all hover:shadow-sm hover:-translate-y-0.5 min-h-[44px] w-full`;
            if (isThisSelected) {
                slot.classList.add('selected');
            }

            slot.addEventListener('click', () => {
                document.querySelectorAll('#weeklyTimeSlots .time-slot').forEach(el => {
                    el.classList.remove('selected', 'scale-105');
                });
                slot.classList.add('selected');
                cal2_selectedTime = time;
                document.getElementById('weeklyHora').value = time;
            });
        } else {
            // NO DISPONIBLE: Se muestra horario con su etiqueta (Pasado o No disponible) y NO permite click/reserva
            const isPast = slotStatus.isPast;
            const badgeText = isPast ? 'Pasado' : 'Ocupado';
            const badgeClass = isPast 
                ? 'text-slate-400 dark:text-slate-500' 
                : 'text-rose-400 dark:text-rose-400/80';
            
            slot.innerHTML = `
                <div class="flex flex-col items-center justify-center gap-0.5 w-full min-w-0" title="${isPast ? 'Horario pasado' : 'Turno no disponible'}">
                    <span class="whitespace-nowrap font-medium text-xs sm:text-sm leading-tight text-slate-400 dark:text-slate-500 line-through decoration-slate-300 dark:decoration-slate-600">${time}&nbsp;hs</span>
                    <span class="text-[9px] font-semibold uppercase tracking-wider ${badgeClass} leading-none max-w-full truncate">${badgeText}</span>
                </div>
            `;
            slot.className = 'time-slot unavailable flex flex-col justify-center items-center py-2 px-2 rounded-xl text-xs sm:text-sm font-medium opacity-55 cursor-not-allowed bg-slate-50/50 dark:bg-slate-800/30 text-slate-400 dark:text-slate-500 border border-slate-100 dark:border-slate-800 min-h-[44px] w-full overflow-hidden select-none pointer-events-none';
        }

        container.appendChild(slot);
    });

    if (prevWeeklyTime && !preservedMatchFound2 && typeof showToast === 'function') {
        showToast(`El horario ${prevWeeklyTime} hs no está disponible para el nuevo servicio o profesional. Por favor elige otro horario.`, 'warning');
    }
    
    if (firstAvailableTime && !cal2_selectedTime) {
        const slots = container.querySelectorAll('.time-slot:not(.unavailable)');
        for(let slot of slots) {
            if (slot.textContent.includes(firstAvailableTime)) {
                slot.click();
                break;
            }
        }
    }
    
    if (slotsGenerated === 0) container.innerHTML = '<div class="col-span-full p-6 text-center text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-xl font-bold">No hay horarios configurados para este día.</div>';
}

function findNextAvailableSlot() {
    const today = new Date(); today.setHours(0,0,0,0);
    for (let d = 0; d < 30; d++) {
        const testDate = new Date(today); testDate.setDate(today.getDate() + d);
        if (window.isWorkingDay(testDate) && (!cal_bookedSlots[toYYYYMMDD(testDate)] || !cal_bookedSlots[toYYYYMMDD(testDate)].includes('blocked_day'))) {
            if (checkDayHasAvailableSlots(testDate)) {
                document.getElementById('nextAvailableText').textContent = `${new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'short' }).format(testDate)}`;
                document.getElementById('nextAvailableBanner').classList.remove('hidden');
                if (!cal2_selectedDate) {
                    weekStartDate = new Date(testDate);
                    selectWeeklyDate(testDate);
                }
                return;
            }
        }
    }
}

// --- LÓGICA DE SELECCIÓN MÚLTIPLE Y BLOQUEOS ---
let isMultiSelectMode = false;
let selectedDates = [];

function toggleMultiSelectMode() {
    isMultiSelectMode = !isMultiSelectMode;
    selectedDates = [];
    
    const multiSelectActions = document.getElementById('multiSelectActions');
    if (multiSelectActions) {
        if (isMultiSelectMode) {
            multiSelectActions.classList.remove('hidden');
            multiSelectActions.classList.add('flex');
        } else {
            multiSelectActions.classList.add('hidden');
            multiSelectActions.classList.remove('flex');
        }
    }
    
    const btnMultiSelect = document.getElementById('btnMultiSelect');
    if (btnMultiSelect) {
        btnMultiSelect.classList.toggle('bg-primary', isMultiSelectMode);
        btnMultiSelect.classList.toggle('text-white', isMultiSelectMode);
        if (isMultiSelectMode) {
            btnMultiSelect.innerHTML = '<span class="material-symbols-outlined text-[18px]">close</span> <span class="hidden sm:inline">Cancelar Bloqueo</span>';
            btnMultiSelect.title = "Haz clic para salir del modo de bloqueo de varios días";
        } else {
            btnMultiSelect.innerHTML = '<span class="material-symbols-outlined text-[18px]">block</span> <span class="hidden sm:inline">Bloquear Varios Días</span>';
            btnMultiSelect.title = "Activa el modo para seleccionar y bloquear varios días enteros de tu agenda a la vez";
        }
    }
    
    if (typeof updateMultiSelectUI === 'function') {
        updateMultiSelectUI();
    }
    cal_renderCalendar();
}

window.updateMultiSelectUI = function() {
    const instruction = document.getElementById('multiSelectInstruction');
    const activeDiv = document.getElementById('multiSelectActive');
    const btnBlock = document.getElementById('btnBulkBlock');
    const btnUnblock = document.getElementById('btnBulkUnblock');
    const countSpan = document.getElementById('selectedDaysCount');

    if (!instruction || !activeDiv) return;

    if (selectedDates.length === 0) {
        instruction.classList.remove('hidden');
        activeDiv.classList.add('hidden');
        activeDiv.classList.remove('flex');
    } else {
        instruction.classList.add('hidden');
        activeDiv.classList.remove('hidden');
        activeDiv.classList.add('flex');
        if (countSpan) countSpan.textContent = selectedDates.length;

        let hasBlocked = false;
        let hasUnblocked = false;

        selectedDates.forEach(dateStr => {
            const isGeneralBlock = cal_bookedSlots[dateStr] && cal_bookedSlots[dateStr].includes('blocked_day');
            let isProfBlock = cal_bookedSlots[dateStr] && cal_bookedSlots[dateStr].includes('blocked_day_prof');
            if (!globalSelectedProfessional || globalSelectedProfessional === 'columnas' || globalSelectedProfessional === 'Cualquiera (Sin preferencia)') {
                isProfBlock = false;
            }
            
            if (isGeneralBlock || isProfBlock) {
                hasBlocked = true;
            } else {
                hasUnblocked = true;
            }
        });

        if (btnBlock) btnBlock.classList.toggle('hidden', !hasUnblocked);
        if (btnUnblock) btnUnblock.classList.toggle('hidden', !hasBlocked);
    }
};

window.handleDayClick = function(date) {
    if (isMultiSelectMode) {
        const dStr = toYYYYMMDD(date);
        const index = selectedDates.indexOf(dStr);
        if (index > -1) selectedDates.splice(index, 1);
        else selectedDates.push(dStr);
        
        updateMultiSelectUI();
        if (document.getElementById('adminWeeklyGrid')) {
            renderAdminWeeklyGrid(); // update weekly view
        } else {
            cal_renderCalendar(); // update monthly view
        }
        return;
    }
    cal_selectDate(date); // Si no está en multiselección, se comporta normal
};

window.bulkAction = function(action) { // action = 'block_day' o 'unblock_day'
    if (selectedDates.length === 0) {
        showToast('Selecciona al menos un día.', 'error');
        return;
    }
    
    const actionText = action === 'block_day' ? 'Bloquear Todos' : 'Desbloquear Todos';
    const title = action === 'block_day' ? 'Bloqueo Múltiple' : 'Desbloqueo Múltiple';
    const msg = action === 'block_day' 
        ? `¿Bloquear los ${selectedDates.length} días seleccionados?` 
        : `¿Desbloquear los ${selectedDates.length} días seleccionados?`;
    const btnColor = action === 'block_day' ? 'bg-red-500 hover:bg-red-600' : 'bg-green-500 hover:bg-green-600';
    
    showConfirm(title, msg, actionText, btnColor, () => {
        const promises = selectedDates.map(dateStr => {
            let bodyParams = `fecha=${dateStr}&action=${action}`;
            if (globalSelectedProfessional && globalSelectedProfessional !== 'columnas' && globalSelectedProfessional !== 'Cualquiera (Sin preferencia)') {
                bodyParams += `&profesional=${encodeURIComponent(globalSelectedProfessional)}`;
            }
            return fetch('backend/gestionar_turnos.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: bodyParams
            }).then(r => r.json());
        });

        return Promise.all(promises).then(() => {
            showToast(`Días ${action === 'block_day' ? 'bloqueados' : 'desbloqueados'} exitosamente`, 'success');
            toggleMultiSelectMode();
            window.refreshCalendarData();
        }).catch(() => showToast('Hubo errores al procesar la acción', 'error'));
    });
};

window.bloquearHorario = function(fecha, hora, prof = null) {
    showConfirm('Bloquear Horario', `¿Deseas bloquear las ${hora} del día ${fecha}?`, 'Bloquear', 'bg-red-500 hover:bg-red-600', () => {
        const formData = new FormData();
        formData.append('action', 'block_time');
        formData.append('fecha', fecha);
        formData.append('hora', hora);
        
        const profToBlock = prof || globalSelectedProfessional;
        if (profToBlock && profToBlock !== 'Cualquiera (Sin preferencia)' && profToBlock !== 'columnas') {
            formData.append('profesional', profToBlock);
        }

        return fetch('backend/gestionar_turnos.php', { method: 'POST', body: formData })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                showToast('Horario bloqueado', 'success');
                window.refreshCalendarData();
            } else {
                showToast(data.error || 'Error al bloquear', 'error');
            }
        }).catch(() => showToast('Error de red', 'error'));
    });
};

window.syncCouponFieldVisibility = function(conf) {
    const enabled = conf && (conf.usar_cupones_descuento == 1 || conf.usar_cupones_descuento === '1' || conf.usar_cupones_descuento === true);
    const boxM = document.getElementById('boxCuponDescuentoBooking');
    const boxW = document.getElementById('weeklyBoxCuponDescuentoBooking');
    if (boxM) {
        if (enabled) boxM.classList.remove('hidden');
        else boxM.classList.add('hidden');
    }
    if (boxW) {
        if (enabled) boxW.classList.remove('hidden');
        else boxW.classList.add('hidden');
    }

    const setupFeedback = (inputId, feedbackId) => {
        const input = document.getElementById(inputId);
        const feedback = document.getElementById(feedbackId);
        if (!input || !feedback || input.dataset.feedbackAttached) return;
        input.dataset.feedbackAttached = 'true';

        input.addEventListener('blur', async () => {
            const val = input.value.trim();
            if (!val) {
                feedback.className = 'hidden text-xs font-bold mt-1.5 ml-1';
                feedback.textContent = '';
                return;
            }
            feedback.className = 'text-xs font-bold mt-1.5 ml-1 text-slate-400 block';
            feedback.textContent = 'Verificando cupón...';
            const check = await window.validarCuponAntesDeReservar(val, negocioSlug);
            if (check.valid) {
                feedback.className = 'text-xs font-bold mt-1.5 ml-1 text-emerald-600 dark:text-emerald-400 flex items-center gap-1 block';
                feedback.innerHTML = `<span class="material-symbols-outlined text-[15px]">check_circle</span> ${check.message || `Cupón válido (${check.descuentoPct}% OFF)`}`;
            } else {
                feedback.className = 'text-xs font-bold mt-1.5 ml-1 text-rose-500 flex items-center gap-1 block';
                feedback.innerHTML = `<span class="material-symbols-outlined text-[15px]">error</span> ${check.error || 'Cupón inválido'}`;
            }
        });

        input.addEventListener('input', () => {
            if (!input.value.trim()) {
                feedback.className = 'hidden text-xs font-bold mt-1.5 ml-1';
                feedback.textContent = '';
            }
        });
    };

    setupFeedback('bookingCuponDescuento', 'bookingCuponFeedback');
    setupFeedback('weeklyCuponDescuento', 'weeklyCuponFeedback');
};

window.copyAliasToClipboard = function(text) {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => {
            if (typeof showToast === 'function') showToast('¡Alias / Datos copiados al portapapeles!', 'success');
        }).catch(() => {});
    }
};

window.updateBookingSuccessModalContent = function(data) {
    const content = document.getElementById('bookingSuccessModalContent');
    if (!content || !data) return;

    const isHold1h = data.reserva_sena_1h == 1 || data.reserva_sena_1h === '1' || data.reserva_sena_1h === true;
    const aliasText = (data.datos_transferencia || '').trim();
    const wppRaw = (data.whatsapp_comprobante || '').replace(/\D/g, '');
    const pctSena = parseInt(data.porcentaje_sena) || 50;
    const montoSena = parseFloat(data.monto_sena) || 0;
    const precioServicio = parseFloat(data.precio_servicio) || 0;
    const cuponUsado = data.cupon_aplicado || '';
    const descPct = parseInt(data.descuento_pct) || 0;

    if (!isHold1h && !cuponUsado) return;

    let cuponBannerHtml = '';
    if (cuponUsado && descPct > 0) {
        cuponBannerHtml = `
            <div class="mb-4 p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center justify-center gap-1.5">
                <span class="material-symbols-outlined text-[18px] text-emerald-600">local_activity</span>
                <span>¡Cupón <strong>${cuponUsado}</strong> aplicado (${descPct}% OFF)!</span>
            </div>
        `;
    }

    if (isHold1h) {
        const wppMsg = `Hola! Acabo de reservar un turno en ${data.business_name || 'su agenda'} para el ${data.fecha_display || ''} a las ${data.hora || ''} hs (${data.servicio || ''}). Adjunto el comprobante de la seña para confirmar mi reserva.`;
        const wppUrl = wppRaw ? `https://wa.me/${wppRaw}?text=${encodeURIComponent(wppMsg)}` : '';
        const safeAliasAttr = aliasText.replace(/'/g, "\\'").replace(/\r?\n/g, ' ');

        content.innerHTML = `
            <div class="w-16 h-16 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center mx-auto mb-4 shadow-sm">
                <span class="material-symbols-outlined text-3xl">timer</span>
            </div>
            <span class="bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-black px-3 py-1 rounded-full uppercase tracking-wider inline-block mb-2">
                ⏱️ Reserva retenida por 1 Hora
            </span>
            <h3 class="text-xl sm:text-2xl font-extrabold text-slate-800 dark:text-slate-100 mb-2">
                ¡Abona la seña para confirmar!
            </h3>
            <p class="text-slate-600 dark:text-slate-300 text-xs sm:text-sm mb-4 leading-relaxed">
                Tu turno quedó pre-reservado automáticamente por <strong>1 hora</strong>.${precioServicio > 0 ? ` Total: <strong>$${precioServicio.toLocaleString('es-AR')}</strong>.` : ''} Debes abonar la seña${montoSena > 0 ? ` de <strong>$${montoSena.toLocaleString('es-AR')}</strong> (${pctSena}%)` : ` (${pctSena}%)`} en menos de 1 hora, de lo contrario se dará de baja la reserva.
            </p>
            ${cuponBannerHtml}
            ${aliasText ? `
                <div class="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl p-3.5 mb-4 text-left">
                    <div class="flex items-center justify-between gap-2 mb-1">
                        <span class="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Alias / Datos Bancarios</span>
                        <button type="button" onclick="window.copyAliasToClipboard('${safeAliasAttr}')" class="text-[11px] font-bold text-[#D11149] hover:underline flex items-center gap-0.5 cursor-pointer">
                            <span class="material-symbols-outlined text-[14px]">content_copy</span> Copiar
                        </button>
                    </div>
                    <p class="text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-100 break-words whitespace-pre-line">${aliasText}</p>
                </div>
            ` : ''}
            ${wppUrl ? `
                <a href="${wppUrl}" target="_blank" class="w-full mb-2.5 bg-[#25D366] hover:bg-[#20bd5a] text-white font-extrabold py-3.5 px-4 rounded-xl transition-all flex items-center justify-center gap-2 text-xs sm:text-sm shadow-md shadow-[#25D366]/20">
                    <span class="material-symbols-outlined text-[18px]">chat</span> Compartir Comprobante (${wppRaw})
                </a>
            ` : ''}
            <button onclick="closeBookingSuccessModal()" class="w-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold py-3 rounded-xl transition-all text-xs sm:text-sm cursor-pointer">
                Entendido
            </button>
        `;
    } else if (cuponBannerHtml) {
        const pEl = content.querySelector('p');
        if (pEl) {
            pEl.insertAdjacentHTML('afterend', cuponBannerHtml);
        }
    }
};

window.validarCuponAntesDeReservar = async function(codigo, slug) {
    const cod = (codigo || '').trim();
    if (!cod) {
        return { valid: true, descuentoPct: 0, codigo: '', message: '' };
    }
    const safeSlug = slug || negocioSlug || '';
    try {
        const url = 'backend/validar_cupon_negocio.php?negocio=' + encodeURIComponent(safeSlug) + '&codigo=' + encodeURIComponent(cod) + '&_t=' + Date.now();
        const res = await fetch(url, {
            method: 'GET',
            headers: { 'Accept': 'application/json' }
        });
        const data = await res.json();
        if (data && data.success) {
            return {
                valid: true,
                descuentoPct: parseInt(data.porcentaje_descuento || 0),
                codigo: data.codigo || cod,
                message: data.message || ''
            };
        } else {
            return {
                valid: false,
                descuentoPct: 0,
                codigo: cod,
                error: (data && data.error) ? data.error : 'El cupón ingresado no es válido o no existe.'
            };
        }
    } catch(e) {
        return {
            valid: false,
            descuentoPct: 0,
            codigo: cod,
            error: 'No se pudo verificar el cupón por problemas de conexión. Intenta nuevamente.'
        };
    }
};

window.verificarAvisoPrevioSena = async function(config, onContinue, bookingContext = {}) {
    const cfg = config || window.businessWebConfig || {};
    const pName = (bookingContext.professionalName || '').trim();
    
    // Resolver alias de transferencia: del profesional si tiene uno propio configurado, sino el del negocio
    let alias = (cfg.datos_transferencia || '').trim();
    if (pName && cfg.profs_datos_transferencia && cfg.profs_datos_transferencia[pName.toLowerCase()]) {
        alias = cfg.profs_datos_transferencia[pName.toLowerCase()].trim();
    }

    const tieneSena = (cfg.reserva_sena_1h == 1 || cfg.reserva_sena_1h === '1' || cfg.reserva_sena_1h === true) || 
                      (alias !== '' && parseInt(cfg.porcentaje_sena) > 0);
    
    if (!tieneSena) {
        onContinue(null);
        return;
    }

    // Retener el horario inmediatamente en la base de datos para evitar que otro cliente reserve el mismo turno
    let holdInfo = null;
    if (bookingContext.formEl) {
        try {
            if (bookingContext.btnSubmit) {
                bookingContext.btnSubmit.disabled = true;
                bookingContext.btnSubmit.textContent = 'Reservando horario...';
            }
            const holdFd = new FormData(bookingContext.formEl);
            holdFd.append('negocio', bookingContext.negocioSlug || negocioSlug || '');
            holdFd.append('sena_action', 'hold');
            const holdRes = await fetch('backend/enviar_turno.php', { method: 'POST', body: holdFd });
            const holdTxt = await holdRes.text();
            let holdJson = null;
            try { holdJson = JSON.parse(holdTxt); } catch(eH) {}
            if (bookingContext.btnSubmit && bookingContext.originalBtnText !== undefined) {
                bookingContext.btnSubmit.disabled = false;
                if (bookingContext.restoreBtnHtml) bookingContext.btnSubmit.innerHTML = bookingContext.originalBtnText;
                else bookingContext.btnSubmit.textContent = bookingContext.originalBtnText;
            }
            if (!holdJson || !holdJson.success || !holdJson.hold_id) {
                const errMsg = (holdJson && holdJson.error) ? holdJson.error : 'El horario seleccionado acaba de ser reservado por otra persona. Elegí otro horario.';
                if (bookingContext.msgDiv) {
                    bookingContext.msgDiv.className = 'p-4 rounded-xl text-sm mt-2 font-medium bg-red-100 text-red-800';
                    bookingContext.msgDiv.classList.remove('hidden');
                    bookingContext.msgDiv.textContent = errMsg;
                }
                if (typeof showToast === 'function') showToast(errMsg, 'error');
                if (typeof cal_fetchBookedTimes === 'function') cal_fetchBookedTimes();
                return;
            }
            holdInfo = { hold_id: holdJson.hold_id, hold_token: holdJson.hold_token };
            if (typeof cal_fetchBookedTimes === 'function') cal_fetchBookedTimes();
        } catch (errHold) {
            if (bookingContext.btnSubmit && bookingContext.originalBtnText !== undefined) {
                bookingContext.btnSubmit.disabled = false;
                if (bookingContext.restoreBtnHtml) bookingContext.btnSubmit.innerHTML = bookingContext.originalBtnText;
                else bookingContext.btnSubmit.textContent = bookingContext.originalBtnText;
            }
            if (typeof showToast === 'function') showToast('Error de conexión al reservar el horario. Intentá nuevamente.', 'error');
            return;
        }
    }

    const cancelActiveHold = (useBeacon = false) => {
        if (!holdInfo || !holdInfo.hold_id || holdInfo._settled) return;
        holdInfo._settled = true;
        const fd = new FormData();
        fd.append('sena_action', 'cancel_hold');
        fd.append('hold_id', String(holdInfo.hold_id));
        fd.append('hold_token', String(holdInfo.hold_token || ''));
        if (useBeacon && navigator.sendBeacon) {
            try { navigator.sendBeacon('backend/enviar_turno.php', fd); } catch(eB) {}
        } else {
            fetch('backend/enviar_turno.php', { method: 'POST', body: fd })
                .then(() => { if (typeof cal_fetchBookedTimes === 'function') cal_fetchBookedTimes(); })
                .catch(() => {});
        }
    };

    const onPageLeaveCancelHold = () => cancelActiveHold(true);
    window.addEventListener('pagehide', onPageLeaveCancelHold);
    window.addEventListener('beforeunload', onPageLeaveCancelHold);

    const detachLeaveListeners = () => {
        window.removeEventListener('pagehide', onPageLeaveCancelHold);
        window.removeEventListener('beforeunload', onPageLeaveCancelHold);
    };

    const pct = parseInt(cfg.porcentaje_sena) || 50;

    // Resolver servicio seleccionado y calcular montos
    let precioBase = 0;
    let senaFijaServicio = 0;
    const sName = (bookingContext.serviceName || '').trim();
    if (sName && Array.isArray(services) && services.length > 0) {
        let match = null;
        if (pName && pName !== 'Cualquiera' && !pName.includes('Sin preferencia')) {
            match = services.find(s => s.nombre === sName && s.profesional === pName);
        }
        if (!match) {
            match = services.find(s => s.nombre === sName);
        }
        if (match) {
            precioBase = parseFloat(match.precio || 0);
            senaFijaServicio = parseFloat(match.precio_sena || 0);
        }
    }

    const descPct = parseInt(bookingContext.descuentoPct || 0);
    const cuponCod = (bookingContext.cuponCodigo || '').trim();
    let precioConDescuento = precioBase;
    if (descPct > 0 && precioBase > 0) {
        precioConDescuento = Math.round(precioBase * (1 - (descPct / 100)) * 100) / 100;
    }

    let montoSenaCalculado = 0;
    if (precioConDescuento > 0 && pct > 0) {
        montoSenaCalculado = Math.round(precioConDescuento * (pct / 100) * 100) / 100;
    } else if (senaFijaServicio > 0) {
        montoSenaCalculado = senaFijaServicio;
    }

    let modal = document.getElementById('modalPrevioSena');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'modalPrevioSena';
        modal.className = 'fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[9999] flex items-center justify-center p-4 transition-opacity duration-300';
        document.body.appendChild(modal);
    }

    const safeAlias = alias.replace(/'/g, "\\'").replace(/\r?\n/g, ' ');

    let cuponBadgeHtml = '';
    if (cuponCod && descPct > 0) {
        cuponBadgeHtml = `
            <div class="p-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50 text-emerald-800 dark:text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 mb-1">
                <span class="material-symbols-outlined text-[16px] text-emerald-600">local_activity</span>
                <span>¡Cupón <strong>${cuponCod}</strong> (${descPct}% OFF)!</span>
            </div>
        `;
    }

    const descuentoMonto = Math.max(0, precioBase - precioConDescuento);
    let desgloseSenaHtml = `
        <div class="bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 rounded-2xl p-4 text-left space-y-2">
            <div class="space-y-1 pb-2 border-b border-amber-200/60 dark:border-amber-800/40 text-xs">
                <div class="flex justify-between items-center text-slate-600 dark:text-slate-300">
                    <span>Subtotal del servicio:</span>
                    <span class="font-bold text-slate-800 dark:text-slate-100">$${precioBase.toLocaleString('es-AR')}</span>
                </div>
                ${descPct > 0 ? `
                <div class="flex justify-between items-center text-emerald-700 dark:text-emerald-400 font-semibold">
                    <span>Descuento cupón (${descPct}%):</span>
                    <span>-$${descuentoMonto.toLocaleString('es-AR')}</span>
                </div>` : ''}
                <div class="flex justify-between items-center text-sm font-extrabold text-slate-900 dark:text-slate-100 pt-1">
                    <span>Total final:</span>
                    <span>$${precioConDescuento.toLocaleString('es-AR')}</span>
                </div>
            </div>
            <div class="flex justify-between items-center pt-1">
                <div>
                    <span class="text-[11px] font-black uppercase tracking-wider text-amber-900 dark:text-amber-300 block">
                        Seña a transferir (${pct}%):
                    </span>
                    <span class="text-[10px] text-slate-500 dark:text-slate-400">Para asegurar tu turno</span>
                </div>
                <div class="text-2xl sm:text-3xl font-black text-[#D11149]">
                    $${montoSenaCalculado.toLocaleString('es-AR')}
                </div>
            </div>
        </div>
    `;

    modal.innerHTML = `
        <div class="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl border border-amber-200 dark:border-slate-800 text-center space-y-4">
            <div class="w-14 h-14 bg-amber-100 dark:bg-amber-950/60 text-amber-600 rounded-2xl flex items-center justify-center mx-auto shadow-sm">
                <span class="material-symbols-outlined text-3xl">payments</span>
            </div>
            <div>
                <span class="bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 dark:border-amber-800 text-[11px] font-black px-3 py-1 rounded-full uppercase tracking-wider inline-block mb-2">
                    Seña Requerida
                </span>
                <h3 class="text-xl font-extrabold text-slate-900 dark:text-slate-100">
                    Información Importante de Seña
                </h3>
                ${holdInfo ? `
                    <div class="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-extrabold">
                        <span class="material-symbols-outlined text-[14px] text-emerald-600">lock</span>
                        <span>Tu horario quedó reservado provisoriamente</span>
                    </div>
                ` : ''}
                <p class="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Para asegurar tu turno es necesario transferir el <strong>${pct}%</strong> de seña${montoSenaCalculado > 0 ? ` (<strong>$${montoSenaCalculado.toLocaleString('es-AR')}</strong>)` : ''}.
                </p>
            </div>

            ${cuponBadgeHtml}
            ${desgloseSenaHtml}

            <p class="text-[11px] text-slate-500 dark:text-slate-400 font-medium leading-relaxed">
                Al hacer clic en <strong>Continuar</strong>, verás los datos bancarios para transferir, comenzará a correr el tiempo para enviar el comprobante por WhatsApp y tu reserva quedará registrada. Si salís sin continuar, el horario se liberará automáticamente.
            </p>

            <div class="pt-2 space-y-2">
                <button type="button" id="btnContinuarConSena" class="w-full py-3 px-5 rounded-xl bg-gradient-to-r from-[#D11149] to-[#FC8712] text-white font-extrabold text-sm shadow-md hover:opacity-95 transition-all flex items-center justify-center gap-2 cursor-pointer">
                    <span>Continuar y Ver Datos para Transferir</span>
                    <span class="material-symbols-outlined text-[18px]">arrow_forward</span>
                </button>
                <button type="button" id="btnCancelarPrevioSena" class="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition-colors cursor-pointer">
                    Cancelar y Liberar Horario
                </button>
            </div>
        </div>
    `;

    modal.classList.remove('hidden');

    modal.querySelector('#btnCancelarPrevioSena').onclick = () => {
        detachLeaveListeners();
        cancelActiveHold(false);
        modal.classList.add('hidden');
    };

    modal.querySelector('#btnContinuarConSena').onclick = () => {
        detachLeaveListeners();
        if (holdInfo) holdInfo._settled = true;
        modal.classList.add('hidden');
        onContinue(holdInfo);
    };
};

function toYYYYMMDD(date) {
    return new Date(date.getTime() - (date.getTimezoneOffset() * 60000)).toISOString().split('T')[0];
}

document.addEventListener('DOMContentLoaded', () => {
    if (typeof applyWebCustomization === 'function') applyWebCustomization();
    if (typeof fetchServices === 'function') fetchServices();
    
    if (isAdmin) {
        fetchAllAppointments(); 
        const adminMenu = document.getElementById('adminProfileMenu');
        if (adminMenu) adminMenu.classList.replace('hidden', 'flex');
        const adminControls = document.getElementById('adminControls');
        if (adminControls) {
            adminControls.classList.remove('hidden');
            if (adminControls.classList.contains('flex-wrap')) adminControls.classList.add('flex');
        }
        const btnMultiSelect = document.getElementById('btnMultiSelect');
        if (btnMultiSelect && !document.getElementById('weeklyCalendarView')) { btnMultiSelect.classList.remove('hidden'); btnMultiSelect.classList.add('flex'); }
    }
    
    const form = document.getElementById('weeklyBookingForm');
    if (form) {
        fetch(negocioSlug ? `backend/guardar_web.php?n=${negocioSlug}` : `backend/guardar_web.php`).then(r => r.json()).then(conf => {
            if (conf) {
                window.businessWebConfig = Object.assign(window.businessWebConfig || {}, conf);
                if (typeof window.syncCouponFieldVisibility === 'function') window.syncCouponFieldVisibility(window.businessWebConfig);
                if ((!isAdmin || isPreviewMode) && typeof window.updateClientEditorialHeader === 'function') {
                    window.updateClientEditorialHeader(true);
                    const step1El = document.getElementById('step1Modal');
                    if (step1El && !step1El.classList.contains('hidden') && Array.isArray(services) && services.length > 0) {
                        initWizard();
                    }
                }
            }
        }).catch(() => {});
        document.getElementById('prevWeek').addEventListener('click', () => { 
            const effectiveIsAdmin = isAdmin && !isPreviewMode;
            if (!effectiveIsAdmin) {
                const currentStartOfWeek = window.getStartOfWeek(new Date());
                if (weekStartDate <= currentStartOfWeek) return;
            }
            weekStartDate.setDate(weekStartDate.getDate() - 7); 
            renderWeeklyCalendar(); 
        });
        document.getElementById('nextWeek').addEventListener('click', () => { weekStartDate.setDate(weekStartDate.getDate() + 7); renderWeeklyCalendar(); });

        form.addEventListener('submit', async function(e) {
            e.preventDefault();
            if (!weeklySelectedService) return showToast('Por favor, selecciona un servicio.', 'error');
            if (!cal2_selectedTime) return showToast('Por favor, selecciona un horario en la grilla.', 'error');
            
            const btn = document.getElementById('btnWeeklySubmit');
            const originalBtnHtml = btn ? btn.innerHTML : 'Confirmar Reserva';
            const cuponInput = document.getElementById('weeklyCuponDescuento');
            const cuponVal = cuponInput ? cuponInput.value.trim() : '';

            let couponData = { valid: true, descuentoPct: 0, codigo: '' };
            if (cuponVal) {
                if (btn) { btn.disabled = true; btn.textContent = 'Validando cupón...'; }
                couponData = await window.validarCuponAntesDeReservar(cuponVal, negocioSlug);
                if (!couponData.valid) {
                    if (btn) { btn.disabled = false; btn.innerHTML = originalBtnHtml; }
                    return showToast(couponData.error || 'El cupón ingresado no es válido.', 'error');
                }
            }
            
            const doSubmitWeekly = (holdInfo = null) => {
                const formData = new FormData(form);
                formData.append('negocio', negocioSlug);
                if (holdInfo && holdInfo.hold_id) {
                    formData.append('sena_action', 'confirm_hold');
                    formData.append('hold_id', String(holdInfo.hold_id));
                    formData.append('hold_token', String(holdInfo.hold_token || ''));
                }
                if (btn) { btn.disabled = true; btn.textContent = 'Enviando...'; }
                
                fetch('backend/enviar_turno.php', { method: 'POST', body: formData })
                .then(async res => {
                    const text = await res.text();
                    try {
                        return JSON.parse(text);
                    } catch(e) {
                        return { success: false, error: (text && text.length < 250) ? text : 'Ocurrió un error en el servidor.' };
                    }
                }).then(data => {
                    if (data && data.success) {
                        if (typeof window.updateBookingSuccessModalContent === 'function') window.updateBookingSuccessModalContent(data);
                        document.getElementById('bookingSuccessModal').classList.remove('hidden');
                        setTimeout(() => { document.getElementById('bookingSuccessModal').classList.remove('opacity-0'); document.getElementById('bookingSuccessModalContent').classList.remove('scale-95'); }, 10);
                    } else showToast((data && data.error) ? data.error : 'Ocurrió un error al procesar el turno.', 'error');
                }).catch(err => showToast((err && err.message) ? err.message : 'Error de conexión.', 'error')).finally(() => { 
                    if (btn) { btn.disabled = false; btn.innerHTML = originalBtnHtml; }
                });
            };

            window.verificarAvisoPrevioSena(window.businessWebConfig, doSubmitWeekly, {
                serviceName: weeklySelectedService,
                professionalName: globalSelectedProfessional,
                descuentoPct: couponData.descuentoPct,
                cuponCodigo: couponData.codigo,
                formEl: form,
                negocioSlug: negocioSlug,
                btnSubmit: btn,
                originalBtnText: originalBtnHtml,
                restoreBtnHtml: true
            });
        });
        
        const prevClientBtnWeekly = document.getElementById('previewClientBtnWeekly');
        if (prevClientBtnWeekly) {
            prevClientBtnWeekly.addEventListener('click', () => {
                isPreviewMode = !isPreviewMode;
                if (isPreviewMode) {
                    prevClientBtnWeekly.innerHTML = '<span class="material-symbols-outlined text-sm">visibility_off</span> Salir de Vista Cliente';
                    prevClientBtnWeekly.classList.replace('bg-white', 'bg-slate-800');
                    prevClientBtnWeekly.classList.replace('text-primary', 'text-white');
                } else {
                    prevClientBtnWeekly.innerHTML = '<span class="material-symbols-outlined text-sm">visibility</span> Vista Cliente';
                    prevClientBtnWeekly.classList.replace('bg-slate-800', 'bg-white');
                    prevClientBtnWeekly.classList.replace('text-white', 'text-primary');
                }
                if (typeof window.syncCalendarNavbarMode === 'function') window.syncCalendarNavbarMode(window.businessWebConfig);
                initWizard();
            });
        }
        
        const adminPrevWBtn = document.getElementById('adminPrevWeekBtn');
        const adminNextWBtn = document.getElementById('adminNextWeekBtn');
        if (adminPrevWBtn) adminPrevWBtn.addEventListener('click', () => { weekStartDate.setDate(weekStartDate.getDate() - 7); renderAdminWeeklyGrid(); });
        if (adminNextWBtn) adminNextWBtn.addEventListener('click', () => { weekStartDate.setDate(weekStartDate.getDate() + 7); renderAdminWeeklyGrid(); });
    }
    
    // Funciones del calendario mensual interactivo
    const bookingForm = document.getElementById('bookingForm');
    const previewClientBtn = document.getElementById('previewClientBtn');
    
    if (previewClientBtn) {
        previewClientBtn.addEventListener('click', () => {
            isPreviewMode = !isPreviewMode;
            const shareBtn = document.querySelector('#adminControls button[onclick="copyMyLink()"]');
            const manageBtn = document.getElementById('manageServicesBtn');
            const multiSelectBtn = document.getElementById('btnMultiSelect');
            const papeleraBtn = document.querySelector('#adminControls button[onclick="openPapeleraModal()"]');

            if (isPreviewMode) {
                // --- Entrando en Vista Cliente ---
                if(shareBtn) shareBtn.classList.add('hidden');
                if(manageBtn) manageBtn.classList.add('hidden');
                if(multiSelectBtn) multiSelectBtn.classList.add('hidden');
                if(papeleraBtn) papeleraBtn.classList.add('hidden');

                previewClientBtn.innerHTML = '<span class="material-symbols-outlined text-[20px]">visibility_off</span> Salir de Vista Cliente';
                previewClientBtn.classList.replace('bg-white', 'bg-slate-800');
                previewClientBtn.classList.replace('text-slate-600', 'text-white');
                previewClientBtn.classList.remove('hover:text-primary');
                
                if (globalSelectedProfessional === 'columnas') {
                    globalSelectedProfessional = '';
                    cal_fetchBookedTimes();
                }
            } else {
                // --- Saliendo de Vista Cliente ---
                if(shareBtn) shareBtn.classList.remove('hidden');
                if(manageBtn) manageBtn.classList.remove('hidden');
                if(multiSelectBtn) multiSelectBtn.classList.remove('hidden');
                if (typeof window.syncCalendarPapeleraVisibility === 'function') {
                    window.syncCalendarPapeleraVisibility(window.businessWebConfig && window.businessWebConfig.plan);
                } else if(papeleraBtn) {
                    papeleraBtn.classList.remove('hidden');
                }

                previewClientBtn.innerHTML = '<span class="material-symbols-outlined text-[20px]">visibility</span> Vista Cliente';
                previewClientBtn.classList.replace('bg-slate-800', 'bg-white');
                previewClientBtn.classList.replace('text-white', 'text-slate-600');
                previewClientBtn.classList.add('hover:text-primary');
            }
            if (typeof window.syncCalendarNavbarMode === 'function') window.syncCalendarNavbarMode(window.businessWebConfig);
            populateCalendarViewFilter();
            updateServiceDropdown();
            updateProfServicesDisplay();
            cal_renderCalendar();
            if (cal_selectedDate) cal_selectDate(cal_selectedDate);
            else cal_selectDate(new Date());
        });
    }
    
    window.cargarConfiguracionAjustes = function() {
        return fetch(negocioSlug ? `backend/guardar_web.php?n=${negocioSlug}` : `backend/guardar_web.php`)
        .then(res => res.json())
        .then(config => {
            if (config) {
                window.businessWebConfig = config;
                if (typeof window.syncCalendarPapeleraVisibility === 'function') window.syncCalendarPapeleraVisibility(config.plan);
                if (typeof window.syncCouponFieldVisibility === 'function') window.syncCouponFieldVisibility(config);
                let title = config.nombre_fantasia || config.nombre_negocio || config.titulo || 'Agendatina';
                document.title = title + ' | Reservar tu turno';
                
                const logoSrc = config.logo || config.url_logo || '';
                const favicon = document.getElementById('favicon') || document.querySelector('link[rel="icon"]');
                if (favicon) {
                    favicon.href = logoSrc || 'public/logo.png';
                }

                const navBusinessNameText = document.getElementById('navBusinessNameText');
                if (navBusinessNameText) {
                    navBusinessNameText.textContent = title;
                }

                const logoImg = document.getElementById('navBusinessLogoImg');
                const iconEl = document.getElementById('navBusinessIcon');
                if (logoSrc && logoImg) {
                    logoImg.src = logoSrc;
                    logoImg.classList.remove('hidden');
                    if (iconEl) iconEl.classList.add('hidden');
                } else if (iconEl) {
                    iconEl.classList.remove('hidden');
                    if (logoImg) logoImg.classList.add('hidden');
                }

                // Botón para ver la Página Web del negocio (SOLO si tiene un plan tildado para Página Web: Profesional o Premium)
                const navVerWebBtn = document.getElementById('navVerWebBtn');
                if (navVerWebBtn) {
                    const webSlug = negocioSlug || (config ? config.ruta || config.subdominio : '') || '';
                    const appRoot = window.getCalendarAppRoot(webSlug);
                    const webRuta = webSlug ? `${appRoot}web.html?n=${webSlug}` : `${appRoot}web.html`;
                    navVerWebBtn.href = webRuta;
                    if (window.hasWebPagePlan(config.plan)) {
                        navVerWebBtn.classList.remove('hidden');
                        navVerWebBtn.style.display = 'inline-flex';
                    } else {
                        navVerWebBtn.classList.add('hidden');
                        navVerWebBtn.style.display = 'none';
                    }
                }

                let interval = config.intervalo_turnos;
                generateTimeSlots(config.hora_apertura, config.hora_cierre, interval);
                checkAdminCalendarSession(config);

                if (config.color_primario || config.color_secundario || config.colores_extra_json || config.color_fondo) {
                    if (typeof window.applyUserCustomColors === 'function') {
                        window.applyUserCustomColors(config.color_primario, config.color_secundario, config.colores_extra_json, config.color_fondo);
                    }
                }

                // Aplicar el color de fondo o degradé directamente a la etiqueta <body>
                const customBg = String(config.color_fondo || '').trim();
                const hasCustomBg = customBg && !['#fff', '#ffffff', 'white'].includes(customBg.toLowerCase());
                if (hasCustomBg) {
                    document.body.style.setProperty('background-color', customBg, 'important');
                } else if (config.color_primario || config.color_secundario) {
                    const sColor = config.color_secundario || '#FC8712';
                    document.body.style.setProperty('background-color', `color-mix(in srgb, ${sColor} 14%, #ffffff)`, 'important');
                }

                const isDegradeActive = (config.usar_fondo_degrade === undefined || config.usar_fondo_degrade === null || config.usar_fondo_degrade == 1 || config.usar_fondo_degrade === '1' || config.usar_fondo_degrade === true) && config.usar_fondo_degrade != 0 && config.usar_fondo_degrade !== '0';

                if (isDegradeActive) {
                    document.body.setAttribute('data-degrade', '1');
                    document.body.classList.add('calendar-degrade-active');
                    const pColor = config.color_primario || '#D11149';
                    const sColor = config.color_secundario || '#FC8712';
                    document.body.style.setProperty('background-color', 'transparent', 'important');
                    document.body.style.setProperty('background-image', `linear-gradient(135deg, color-mix(in srgb, ${pColor} 40%, #ffffff) 0%, color-mix(in srgb, ${pColor} 18%, color-mix(in srgb, ${sColor} 18%, #ffffff)) 50%, color-mix(in srgb, ${sColor} 40%, #ffffff) 100%)`, 'important');
                    document.body.style.setProperty('background-attachment', 'fixed', 'important');
                } else {
                    document.body.removeAttribute('data-degrade');
                    document.body.classList.remove('calendar-degrade-active');
                    document.body.style.removeProperty('background-image');
                }

                // Sincronizar tipo de vista de calendario exclusivamente según la configuración elegida en Ajustes
                if (config.tipo_calendario) {
                    const isWeeklyPage = !!document.getElementById('weeklyCalendarView');
                    const appRoot = window.getCalendarAppRoot(negocioSlug || config.ruta || config.subdominio || '');
                    if (config.tipo_calendario === 'semanal' && !isWeeklyPage) {
                        window.location.href = `${appRoot}calendarioSemanal.html` + (negocioSlug ? '?n=' + negocioSlug : '');
                    } else if (config.tipo_calendario === 'clasico' && isWeeklyPage) {
                        window.location.href = `${appRoot}calendarioMensual.html` + (negocioSlug ? '?n=' + negocioSlug : '');
                    }
                }

                return config;
            }
        }).catch(() => {
            document.title = 'Agendatina | Calendario de Turnos';
            const navBusinessNameText = document.getElementById('navBusinessNameText');
            if (navBusinessNameText) navBusinessNameText.textContent = 'Agendatina';
            checkAdminCalendarSession();
        });
    };

    if (bookingForm) {
        const serviceSelect = document.getElementById('serviceSelect');
        const profSelect = document.getElementById('profesionalSelect');

        if (serviceSelect && profSelect) {
            serviceSelect.addEventListener('change', () => {
                const selectedServiceName = serviceSelect.value;
                const matchingServices = services.filter(s => s.nombre === selectedServiceName);
                const professionals = matchingServices
                    .map(s => (s.profesional || '').trim())
                    .filter(p => p && p !== 'Cualquiera (Sin preferencia)' && p !== 'Cualquiera' && p !== 'Sin Asignar' && p !== 'Todos');
                const uniqueProfessionals = [...new Set(professionals)];

                let profHintEl = document.getElementById('profSelectRequiredHint');
                if (!profHintEl && profSelect.parentElement) {
                    profHintEl = document.createElement('p');
                    profHintEl.id = 'profSelectRequiredHint';
                    profHintEl.className = 'hidden text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5 mt-1.5 flex items-center gap-1.5';
                    profHintEl.innerHTML = '<span class="material-symbols-outlined text-[15px] text-amber-600">person_search</span><span>Elegí un profesional para este servicio</span>';
                    profSelect.insertAdjacentElement('afterend', profHintEl);
                }

                profSelect.innerHTML = '';
                if (uniqueProfessionals.length === 0) {
                    profSelect.innerHTML = '<option value="Cualquiera" selected>Profesional disponible</option>';
                    if (profHintEl) profHintEl.classList.add('hidden');
                } else if (uniqueProfessionals.length === 1) {
                    profSelect.innerHTML = `<option value="${escapeHtml(uniqueProfessionals[0])}" selected>${escapeHtml(uniqueProfessionals[0])}</option>`;
                    if (profHintEl) profHintEl.classList.add('hidden');
                } else {
                    profSelect.innerHTML = '<option value="" selected disabled>Elegí un profesional...</option>';
                    uniqueProfessionals.forEach(prof => {
                        profSelect.innerHTML += `<option value="${escapeHtml(prof)}">${escapeHtml(prof)}</option>`;
                    });
                }

                const matchedGlobal = globalSelectedProfessional
                    ? uniqueProfessionals.find(u => (typeof window.isSameProf === 'function' ? window.isSameProf(u, globalSelectedProfessional) : u === globalSelectedProfessional))
                    : null;

                if (uniqueProfessionals.length > 1) {
                    // Servicio ofrecido por varios profesionales: dejar vacío para que el cliente elija y avisarle
                    profSelect.value = '';
                    globalSelectedProfessional = '';
                    if (profHintEl) profHintEl.classList.remove('hidden');
                    const globalFilter = document.getElementById('calendarViewFilter');
                    if (globalFilter) globalFilter.value = '';
                } else if (matchedGlobal) {
                    profSelect.value = matchedGlobal;
                    globalSelectedProfessional = matchedGlobal;
                    if (profHintEl) profHintEl.classList.add('hidden');
                } else if (uniqueProfessionals.length === 1) {
                    profSelect.value = uniqueProfessionals[0];
                    globalSelectedProfessional = uniqueProfessionals[0];
                    if (profHintEl) profHintEl.classList.add('hidden');
                    const globalFilter = document.getElementById('calendarViewFilter');
                    if (globalFilter) {
                        const optExists = Array.from(globalFilter.options).some(opt => opt.value === globalSelectedProfessional);
                        globalFilter.value = optExists ? globalSelectedProfessional : '';
                    }
                } else {
                    globalSelectedProfessional = '';
                    if (profHintEl) profHintEl.classList.add('hidden');
                    const globalFilter = document.getElementById('calendarViewFilter');
                    if (globalFilter) globalFilter.value = '';
                }
                syncCustomServiceTrigger();
                updateProfServicesDisplay();
                
                updateSelectedServicePriceDisplay();
                if (typeof cal_renderCalendar === 'function') cal_renderCalendar();
                if (typeof renderWeeklyCalendar === 'function') renderWeeklyCalendar();
                if (cal_selectedDate && (!isAdmin || isPreviewMode)) cal_renderTimeSlots(true);
                cal_fetchBookedTimes();
            });
        }

        if (profSelect) {
            profSelect.addEventListener('change', (e) => {
                if (e.target.value) {
                    document.getElementById('profSelectRequiredHint')?.classList.add('hidden');
                }
                const rawVal = e.target.value;
                globalSelectedProfessional = (!rawVal || rawVal === 'Cualquiera (Sin preferencia)' || rawVal === 'Cualquiera') ? '' : rawVal;
                const globalFilter = document.getElementById('calendarViewFilter');
                if (globalFilter) {
                    const optExists = Array.from(globalFilter.options).some(opt => opt.value === globalSelectedProfessional);
                    globalFilter.value = optExists ? globalSelectedProfessional : '';
                }
                updateServiceDropdown();
                updateProfServicesDisplay();
                updateSelectedServicePriceDisplay();
                if (typeof cal_renderCalendar === 'function') cal_renderCalendar();
                if (typeof renderWeeklyCalendar === 'function') renderWeeklyCalendar();
                if (cal_selectedDate && (!isAdmin || isPreviewMode)) cal_renderTimeSlots(true);
                cal_fetchBookedTimes();
            });
        }

        const prevMonthBtn = document.getElementById('prevMonth');
        if (prevMonthBtn) prevMonthBtn.onclick = (e) => { e.preventDefault(); window.cal_changeMonth(-1); };
        
        const nextMonthBtn = document.getElementById('nextMonth');
        if (nextMonthBtn) nextMonthBtn.onclick = (e) => { e.preventDefault(); window.cal_changeMonth(1); };

        bookingForm.addEventListener('submit', async function(e) {
            e.preventDefault();
            const msgDiv = document.getElementById('formMessage');
            const btnSubmit = document.getElementById('btnSubmit');
            const originalBtnText = btnSubmit ? btnSubmit.textContent : 'Solicitar Turno';
            
            if (!cal_selectedTime) {
                msgDiv.className = 'p-4 rounded-xl text-sm mt-2 font-medium bg-red-100 text-red-800';
                msgDiv.classList.remove('hidden');
                msgDiv.textContent = 'Por favor, selecciona un horario disponible.';
                return;
            }

            const srvElChk = document.getElementById('serviceSelect');
            const profElChk = document.getElementById('profesionalSelect');
            if (srvElChk && srvElChk.value && profElChk) {
                const matchSvcsChk = services.filter(s => s.nombre === srvElChk.value && s.profesional && s.profesional.trim() !== '' && s.profesional !== 'Cualquiera (Sin preferencia)' && s.profesional !== 'Cualquiera');
                if (matchSvcsChk.length > 0 && (!profElChk.value || profElChk.value === 'Cualquiera' || profElChk.value === 'Cualquiera (Sin preferencia)')) {
                    msgDiv.className = 'p-4 rounded-xl text-sm mt-2 font-medium bg-red-100 text-red-800';
                    msgDiv.classList.remove('hidden');
                    msgDiv.textContent = 'Por favor, seleccioná un profesional para este servicio.';
                    return;
                }
            }

            const cuponInput = document.getElementById('bookingCuponDescuento');
            const cuponVal = cuponInput ? cuponInput.value.trim() : '';

            let couponData = { valid: true, descuentoPct: 0, codigo: '' };
            if (cuponVal) {
                if (btnSubmit) { btnSubmit.disabled = true; btnSubmit.textContent = 'Validando cupón...'; }
                couponData = await window.validarCuponAntesDeReservar(cuponVal, negocioSlug);
                if (!couponData.valid) {
                    if (btnSubmit) { btnSubmit.disabled = false; btnSubmit.textContent = originalBtnText; }
                    msgDiv.className = 'p-4 rounded-xl text-sm mt-2 font-medium bg-red-100 text-red-800';
                    msgDiv.classList.remove('hidden');
                    msgDiv.textContent = couponData.error || 'El cupón ingresado no es válido.';
                    if (typeof showToast === 'function') showToast(couponData.error || 'El cupón ingresado no es válido.', 'error');
                    return;
                } else {
                    msgDiv.classList.add('hidden');
                }
            }

            const doSubmitMonthly = (holdInfo = null) => {
                const formData = new FormData(bookingForm);
                formData.append('negocio', negocioSlug);
                if (holdInfo && holdInfo.hold_id) {
                    formData.append('sena_action', 'confirm_hold');
                    formData.append('hold_id', String(holdInfo.hold_id));
                    formData.append('hold_token', String(holdInfo.hold_token || ''));
                }
                
                if (btnSubmit) { btnSubmit.disabled = true; btnSubmit.textContent = 'Enviando...'; }
                
                fetch('backend/enviar_turno.php', { method: 'POST', body: formData })
                .then(async res => {
                    const text = await res.text();
                    try {
                        return JSON.parse(text);
                    } catch(e) {
                        return { success: false, error: (text && text.length < 250) ? text : 'Ocurrió un error en el servidor al procesar el turno.' };
                    }
                })
                .then(data => {
                    if (data && data.success) {
                        const modal = document.getElementById('bookingSuccessModal');
                        const content = document.getElementById('bookingSuccessModalContent');
                        if (modal && content) {
                            if (typeof window.updateBookingSuccessModalContent === 'function') window.updateBookingSuccessModalContent(data);
                            modal.classList.remove('hidden');
                            setTimeout(() => {
                                modal.classList.remove('opacity-0');
                                content.classList.remove('scale-95');
                            }, 10);
                        } else {
                            window.location.reload();
                        }
                    } else {
                        msgDiv.className = 'p-4 rounded-xl text-sm mt-2 font-medium bg-red-100 text-red-800';
                        msgDiv.classList.remove('hidden');
                        msgDiv.textContent = (data && data.error) ? data.error : 'Ocurrió un error al procesar el turno.';
                    }
                }).catch((err) => {
                    msgDiv.className = 'p-4 rounded-xl text-sm mt-2 font-medium bg-red-100 text-red-800';
                    msgDiv.classList.remove('hidden');
                    msgDiv.textContent = (err && err.message) ? err.message : 'Error de conexión. Intenta nuevamente.';
                }).finally(() => { 
                    if (btnSubmit) { btnSubmit.disabled = false; btnSubmit.textContent = originalBtnText; }
                });
            };

            const srvSelect = document.getElementById('serviceSelect');
            const profSelectVal = document.getElementById('profesionalSelect');
            window.verificarAvisoPrevioSena(window.businessWebConfig, doSubmitMonthly, {
                serviceName: srvSelect ? srvSelect.value : '',
                professionalName: profSelectVal ? profSelectVal.value : '',
                descuentoPct: couponData.descuentoPct,
                cuponCodigo: couponData.codigo,
                formEl: bookingForm,
                negocioSlug: negocioSlug,
                btnSubmit: btnSubmit,
                originalBtnText: originalBtnText,
                msgDiv: msgDiv
            });
        });

        window.cargarConfiguracionAjustes().finally(() => {
            cal_renderCalendar();
            cal_fetchBookedTimes();
        });

        window.closeWeeklySlotQueuePanel = function() {
            const panel = document.getElementById('weeklySlotQueuePanel');
            if (panel) panel.classList.add('hidden');
        };

        window.openWeeklySlotQueuePanel = function(dateStr, timeStr, focusId = null) {
            const panel = document.getElementById('weeklySlotQueuePanel');
            const titleEl = document.getElementById('weeklySlotQueueTitle');
            const countEl = document.getElementById('weeklySlotQueueCount');
            const listEl = document.getElementById('weeklySlotQueueList');
            if (!panel || !listEl) return;

            const normHora = String(timeStr || '').trim().substring(0, 5);
            const parts = String(dateStr || '').split('-');
            let dateLabel = dateStr || '';
            if (parts.length === 3) {
                const dObj = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
                if (!isNaN(dObj.getTime())) {
                    dateLabel = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).format(dObj);
                }
            }

            if (titleEl) titleEl.textContent = normHora ? `${dateLabel} · ${normHora} hs` : dateLabel;

            const sourceApts = Array.isArray(allAppointments) ? allAppointments : [];
            const matchingPending = sourceApts
                .filter(a => {
                    if (!a || a.estado !== 'pendiente') return false;
                    if (dateStr && a.fecha !== dateStr) return false;
                    if (normHora && String(a.hora || '').trim().substring(0, 5) !== normHora) return false;
                    return true;
                })
                .sort((a, b) => {
                    const ta = a.created_at ? new Date(String(a.created_at).replace(/-/g, '/')).getTime() : 0;
                    const tb = b.created_at ? new Date(String(b.created_at).replace(/-/g, '/')).getTime() : 0;
                    if (ta !== tb) return ta - tb;
                    return (parseInt(a.id, 10) || 0) - (parseInt(b.id, 10) || 0);
                });

            if (countEl) {
                countEl.textContent = matchingPending.length === 1
                    ? '1 pendiente'
                    : `${matchingPending.length} pendientes (por orden de llegada)`;
            }

            if (matchingPending.length === 0) {
                listEl.innerHTML = `<div class="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 text-center text-xs sm:text-sm text-slate-500 font-medium">No quedan turnos pendientes en este horario.</div>`;
            } else {
                listEl.innerHTML = matchingPending.map((apt, idx) => {
                    const clientName = apt.cliente_nombre || `${apt.nombre || ''} ${apt.apellido || ''}`.trim() || 'Sin nombre';
                    const cel = apt.cliente_celular || apt.celular || '';
                    const isFocused = focusId && String(apt.id) === String(focusId);
                    let createdLabel = '';
                    if (apt.created_at) {
                        const cDate = new Date(String(apt.created_at).replace(/-/g, '/'));
                        if (!isNaN(cDate.getTime())) {
                            createdLabel = `Solicitó el ${String(cDate.getDate()).padStart(2, '0')}/${String(cDate.getMonth() + 1).padStart(2, '0')} a las ${String(cDate.getHours()).padStart(2, '0')}:${String(cDate.getMinutes()).padStart(2, '0')} hs`;
                        }
                    }
                    const orderBadge = idx === 0
                        ? '<span class="px-2.5 py-0.5 rounded-full bg-amber-500 text-white text-[11px] font-black shrink-0">1° en reservar</span>'
                        : `<span class="px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 text-[11px] font-extrabold shrink-0">${idx + 1}° en reservar</span>`;

                    return `
                        <div class="p-4 rounded-2xl border ${isFocused ? 'border-amber-400 bg-amber-50/70 dark:bg-amber-950/35 ring-2 ring-amber-300/70' : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/60'} flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all">
                            <div class="min-w-0 flex-1 space-y-1">
                                <div class="flex items-center flex-wrap gap-2">
                                    ${orderBadge}
                                    <p class="font-bold text-slate-900 dark:text-white text-sm sm:text-base truncate">${escapeHtml(clientName)}</p>
                                </div>
                                <p class="text-xs text-slate-600 dark:text-slate-300 font-medium">
                                    ${escapeHtml(apt.servicio || 'Servicio')}${apt.profesional && apt.profesional !== 'Cualquiera (Sin preferencia)' ? ` · 👤 ${escapeHtml(apt.profesional)}` : ''}${cel ? ` · 📱 ${escapeHtml(cel)}` : ''}
                                </p>
                                ${createdLabel ? `<p class="text-[11px] text-slate-400 dark:text-slate-500 font-medium">${createdLabel}</p>` : ''}
                            </div>
                            <div class="flex items-center gap-2 shrink-0">
                                <button type="button" onclick="window.confirmarTurnoAdmin('${apt.id}')" class="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition-all flex items-center gap-1.5 shadow-sm cursor-pointer">
                                    <span class="material-symbols-outlined text-[16px]">check_circle</span> Confirmar
                                </button>
                                <button type="button" onclick="window.cancelarTurnoAdmin('${apt.id}')" class="bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-xs font-bold px-3.5 py-2.5 rounded-xl transition-all flex items-center gap-1 cursor-pointer" title="Rechazar / Cancelar">
                                    <span class="material-symbols-outlined text-[16px]">close</span> Rechazar
                                </button>
                            </div>
                        </div>
                    `;
                }).join('');
            }

            panel.classList.remove('hidden');
            setTimeout(() => {
                panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 80);
        };

        window.enfocarTurnoEnCalendario = function(focusId, dateOverride = '', horaOverride = '') {
            const urlDateParam = dateOverride || urlParams.get('date') || urlParams.get('fecha') || '';
            const urlHoraParam = horaOverride || urlParams.get('hora') || '';
            let attempts = 0;

            const tryFocus = () => {
                attempts++;
                const matchedApt = focusId && Array.isArray(allAppointments)
                    ? allAppointments.find(a => String(a.id) === String(focusId))
                    : null;

                const targetDateStr = (matchedApt && matchedApt.fecha) || urlDateParam;
                const targetHoraStr = (matchedApt && matchedApt.hora ? String(matchedApt.hora).substring(0, 5) : '') || (urlHoraParam ? String(urlHoraParam).substring(0, 5) : '');

                // Si estamos en vista semanal de administrador, posicionar semana + día móvil exacto
                const adminViewEl = document.getElementById('adminWeeklyView');
                const isAdminWeeklyActive = adminViewEl && !adminViewEl.classList.contains('hidden');

                if (targetDateStr) {
                    const parts = targetDateStr.split('-');
                    if (parts.length === 3) {
                        const parsed = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
                        if (!isNaN(parsed.getTime())) {
                            if (typeof weekStartDate !== 'undefined' && weekStartDate instanceof Date) {
                                const newWeekStart = typeof window.getStartOfWeek === 'function' ? window.getStartOfWeek(parsed) : parsed;
                                const diffDays = Math.round((parsed.getTime() - newWeekStart.getTime()) / (1000 * 60 * 60 * 24));
                                const weekChanged = weekStartDate.getTime() !== newWeekStart.getTime();
                                weekStartDate = newWeekStart;
                                if (diffDays >= 0 && diffDays <= 6 && typeof adminWeeklyMobileDayIdx !== 'undefined') {
                                    adminWeeklyMobileDayIdx = diffDays;
                                }
                                if (isAdminWeeklyActive && typeof renderAdminWeeklyGrid === 'function' && (weekChanged || attempts === 1)) {
                                    renderAdminWeeklyGrid();
                                } else if (!isAdminWeeklyActive && typeof renderWeeklyCalendar === 'function' && weekChanged) {
                                    renderWeeklyCalendar();
                                }
                            }
                        }
                    }
                }

                // Abrir el panel de cola de pendientes (ordenado por quién reservó primero) si corresponde en calendario semanal
                if (isAdminWeeklyActive && targetDateStr && targetHoraStr && Array.isArray(allAppointments) && allAppointments.length > 0) {
                    const hasPendingAtSlot = allAppointments.some(a => a && a.estado === 'pendiente' && a.fecha === targetDateStr && String(a.hora || '').substring(0, 5) === targetHoraStr);
                    if (hasPendingAtSlot) {
                        window.openWeeklySlotQueuePanel(targetDateStr, targetHoraStr, focusId);
                    }
                }

                const focusEl = (focusId ? (
                    document.getElementById('turno-' + focusId) ||
                    document.querySelector(`[data-turno-id="${focusId}"]`) ||
                    document.getElementById('slotcard-' + focusId) ||
                    document.querySelector(`button[onclick*="'${focusId}'"]`)?.closest('.bg-white, .time-slot, div')
                ) : null) || (targetDateStr && targetHoraStr ? document.querySelector(`[data-slot-date="${targetDateStr}"][data-slot-time="${targetHoraStr}"]`) : null);

                if (focusEl) {
                    focusEl.classList.add('ring-4', 'ring-amber-400', 'ring-offset-2', 'bg-amber-50/70', 'transition-all');
                    const queuePanel = document.getElementById('weeklySlotQueuePanel');
                    if (!queuePanel || queuePanel.classList.contains('hidden')) {
                        focusEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }
                    setTimeout(() => {
                        focusEl.classList.remove('ring-4', 'ring-amber-400', 'ring-offset-2', 'bg-amber-50/70');
                    }, 5000);
                } else if (attempts < 16) {
                    setTimeout(tryFocus, 300);
                }
            };
            setTimeout(tryFocus, 450);
        };

        // Auto-selección de fecha y enfoque de turno si vienen en la URL (?date= / ?fecha= / ?hora= / ?focus=)
        setTimeout(() => {
            const urlDate = urlParams.get('date') || urlParams.get('fecha');
            const urlHora = urlParams.get('hora') || '';
            const urlFocus = urlParams.get('focus');
            let targetDate = new Date();

            if (urlDate) {
                const parts = urlDate.split('-');
                if (parts.length === 3) {
                    const parsed = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
                    if (!isNaN(parsed.getTime())) {
                        targetDate = parsed;
                        if (typeof weekStartDate !== 'undefined' && weekStartDate instanceof Date) {
                            const newStart = typeof window.getStartOfWeek === 'function' ? window.getStartOfWeek(parsed) : parsed;
                            weekStartDate = newStart;
                            const diffDays = Math.round((parsed.getTime() - newStart.getTime()) / (1000 * 60 * 60 * 24));
                            if (diffDays >= 0 && diffDays <= 6 && typeof adminWeeklyMobileDayIdx !== 'undefined') {
                                adminWeeklyMobileDayIdx = diffDays;
                            }
                            if (typeof renderWeeklyCalendar === 'function') renderWeeklyCalendar();
                            if (typeof renderAdminWeeklyGrid === 'function' && document.getElementById('adminWeeklyView') && !document.getElementById('adminWeeklyView').classList.contains('hidden')) {
                                renderAdminWeeklyGrid();
                            }
                        }
                    }
                }
            }

            if (typeof cal_selectDate === 'function') {
                cal_selectDate(targetDate);
            }

            if (urlFocus || (urlDate && urlHora)) {
                window.enfocarTurnoEnCalendario(urlFocus, urlDate, urlHora);
            }
        }, 350);

        const manageServicesBtn = document.getElementById('manageServicesBtn');
        if(manageServicesBtn) manageServicesBtn.addEventListener('click', openServicesModal);
        
        if (sessionStorage.getItem('autoOpenServicesModal') === 'true') {
            sessionStorage.removeItem('autoOpenServicesModal');
            if (typeof openServicesModal === 'function') setTimeout(openServicesModal, 400);
        }
        
        const closeServicesBtn = document.getElementById('closeServicesModalBtn');
        if(closeServicesBtn) closeServicesBtn.addEventListener('click', closeServicesModal);
        
        const srvForm = document.getElementById('serviceForm');
        if (srvForm) srvForm.addEventListener('submit', handleServiceFormSubmit);
        
        const cancelEditBtn = document.getElementById('cancelEditBtn');
        if (cancelEditBtn) cancelEditBtn.addEventListener('click', (e) => { e.preventDefault(); resetServiceForm(); });
    } else if (document.getElementById('weeklyCalendarView')) {
        window.cargarConfiguracionAjustes();
    }

    const manualTurnoForm = document.getElementById('manualTurnoForm');
    if (manualTurnoForm) {
        manualTurnoForm.addEventListener('submit', function(e) {
            e.preventDefault();
            const btn = this.querySelector('button[type="submit"]');
            const origText = btn.textContent;
            btn.textContent = 'Guardando...';
            btn.disabled = true;

            fetch('backend/gestionar_turnos.php', {
                method: 'POST',
                body: new FormData(this)
            })
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    showToast('Guardado correctamente', 'success');
                    closeManualTurnoModal();
                    window.refreshCalendarData();
                } else {
                    showToast(data.error || 'Ocurrió un error al guardar.', 'error');
                }
            })
            .catch(() => showToast('Error de conexión.', 'error'))
            .finally(() => {
                btn.textContent = origText;
                btn.disabled = false;
            });
        });
    }
});

window.logoutAdminSession = function() {
    if (typeof window.clearUserCustomColors === 'function') window.clearUserCustomColors();
    sessionStorage.clear();
    localStorage.clear();
    const appRoot = window.getCalendarAppRoot();
    fetch('backend/logout.php')
        .then(() => { window.location.href = `${appRoot}login.html`; })
        .catch(() => { window.location.href = `${appRoot}login.html`; });
};

window.ensureAgendatinaCalendarFooter = function() {
    let footer = document.getElementById('agendatinaFooter');
    if (!footer) {
        footer = document.createElement('footer');
        footer.id = 'agendatinaFooter';
        footer.className = 'w-full border-t border-slate-200/70 dark:border-slate-800/70 bg-white/60 dark:bg-slate-900/60 backdrop-blur-md py-6 mt-12 px-4 text-center';
        const main = document.querySelector('main') || document.body;
        if (main === document.body) {
            document.body.appendChild(footer);
        } else {
            main.parentElement.appendChild(footer);
        }
    }
    footer.className = 'w-full border-t border-slate-200/80 dark:border-slate-800/70 bg-white/80 dark:bg-slate-900/70 backdrop-blur-md py-6 mt-12 px-4 sm:px-6 text-center sm:text-left';
    footer.innerHTML = `
        <div class="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs text-slate-500 dark:text-slate-400">
            <a href="index.html" target="_blank" class="inline-flex items-center justify-center gap-2 hover:opacity-85 transition-opacity shrink-0">
                <img src="public/logo.png" alt="Agendatina" class="h-6 w-auto object-contain">
                <span class="font-brand font-semibold text-lg tracking-tight text-[#d11149]">Agenda<span class="text-[#fc8712]">tina</span></span>
            </a>
            <div class="flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-3 font-medium text-center">
                <span>Sistema de Gestión de Turnos Online 24/7</span>
                <span class="hidden sm:inline text-slate-300">•</span>
                <div class="flex flex-wrap items-center justify-center gap-2.5">
                    <a href="index.html" target="_blank" class="hover:text-[#d11149] font-semibold transition-colors whitespace-nowrap">Conocé Agendatina</a>
                    <span class="text-slate-300">•</span>
                    <a href="terminos.html" target="_blank" class="hover:text-[#d11149] font-semibold transition-colors whitespace-nowrap">Términos y Privacidad</a>
                </div>
            </div>
        </div>
    `;
};

window.syncCalendarNavbarMode = function(config = null) {
    const cfg = config || window.businessWebConfig || {};
    const btnVolver = document.getElementById('btnVolverPanel');
    const brand = document.getElementById('navAgendatinaBrand');
    const sep = document.getElementById('navBrandSeparator');
    const bizSep = document.getElementById('navBizSeparator');
    const bugBtn = document.getElementById('navReportBugBtn');
    const logoutBtn = document.getElementById('navLogoutBtn');
    const sessionBadge = document.getElementById('adminSessionBadge');
    const sessionBadgeText = document.getElementById('adminSessionBadgeText');
    const bizText = document.getElementById('navBusinessNameText');
    const bizLogo = document.getElementById('navBusinessLogoImg');
    const bizIcon = document.getElementById('navBusinessIcon');
    const bizHeader = document.getElementById('navBusinessNameHeader');
    const navVerWebBtn = document.getElementById('navVerWebBtn');
    const adminControls = document.getElementById('adminControls');
    const btnMultiSelect = document.getElementById('btnMultiSelect');

    if (bizHeader) { bizHeader.classList.remove('hidden'); bizHeader.style.display = 'flex'; }

    // 1. Logo y Nombre del Negocio en el Navbar
    const displayTitle = cfg.nombre_fantasia || cfg.nombre_negocio || cfg.titulo || (bizText ? bizText.textContent : '') || 'Reserva de Turnos';
    if (bizText && displayTitle) {
        bizText.textContent = displayTitle;
    }
    const logoSrc = cfg.logo || cfg.url_logo || (bizLogo ? bizLogo.getAttribute('src') : '');
    if (logoSrc && logoSrc.trim() !== '' && bizLogo) {
        bizLogo.src = logoSrc;
        bizLogo.classList.remove('hidden');
        if (bizIcon) bizIcon.classList.add('hidden');
    } else {
        if (bizLogo) bizLogo.classList.add('hidden');
        if (bizIcon) bizIcon.classList.remove('hidden');
    }

    const webSlug = negocioSlug || cfg.ruta || cfg.subdominio || '';
    const appRoot = window.getCalendarAppRoot(webSlug);

    // 2. Botón Página Web: SOLO si el negocio tiene un plan que incluye Página Web (Profesional o Premium; NUNCA en Básico)
    if (navVerWebBtn) {
        navVerWebBtn.href = webSlug ? `${appRoot}web.html?n=${webSlug}` : `${appRoot}web.html`;
        if (window.hasWebPagePlan(cfg.plan)) {
            navVerWebBtn.classList.remove('hidden');
            navVerWebBtn.style.display = 'inline-flex';
        } else {
            navVerWebBtn.classList.add('hidden');
            navVerWebBtn.style.display = 'none';
        }
    }

    // 3. Agendatina nunca va en el navbar de la vista del cliente; toda la info de Agendatina va en el footer
    window.ensureAgendatinaCalendarFooter();
    if (brand) { brand.classList.add('hidden'); brand.style.display = 'none'; }
    if (sep) { sep.classList.add('hidden'); sep.style.display = 'none'; }

    const showAdminUi = Boolean(isAdmin && !isPreviewMode && window._verifiedCalendarAdmin);
    const isDemo = Boolean(window._verifiedCalendarDemo);
    if (brand) brand.href = `${appRoot}${showAdminUi ? 'dashboard.html' : 'index.html'}`;
    if (btnVolver) btnVolver.href = `${appRoot}dashboard.html`;

    if (showAdminUi) {
        if (bizSep) { bizSep.classList.remove('hidden'); bizSep.style.display = 'inline'; }
        if (btnVolver) { btnVolver.classList.remove('hidden'); btnVolver.style.display = 'inline-flex'; }
        if (logoutBtn) { logoutBtn.classList.remove('hidden'); logoutBtn.style.display = 'inline-flex'; }
        if (adminControls) {
            adminControls.classList.remove('hidden');
            if (adminControls.classList.contains('flex-wrap')) adminControls.classList.add('flex');
        }
        if (btnMultiSelect && !document.getElementById('weeklyCalendarView')) {
            btnMultiSelect.classList.remove('hidden');
            btnMultiSelect.classList.add('flex');
        }
        if (sessionBadge) {
            if (isDemo) {
                sessionBadge.classList.remove('hidden');
                sessionBadge.style.display = 'flex';
                if (sessionBadgeText) sessionBadgeText.textContent = 'Modo Demo';
            } else {
                sessionBadge.classList.add('hidden');
                sessionBadge.style.display = 'none';
            }
        }
        if (bugBtn) {
            if (isDemo) {
                bugBtn.classList.add('hidden');
                bugBtn.style.display = 'none';
            } else {
                bugBtn.classList.remove('hidden');
                bugBtn.style.display = 'inline-flex';
            }
        }
    } else {
        // Vista Cliente o Visitante sin cuenta ingresada: ocultar botones de Volver al panel y Reportar error
        if (bizSep) { bizSep.classList.add('hidden'); bizSep.style.display = 'none'; }
        if (btnVolver) { btnVolver.classList.add('hidden'); btnVolver.style.display = 'none'; }
        if (logoutBtn) { logoutBtn.classList.add('hidden'); logoutBtn.style.display = 'none'; }
        if (sessionBadge) { sessionBadge.classList.add('hidden'); sessionBadge.style.display = 'none'; }
        if (bugBtn) { bugBtn.classList.add('hidden'); bugBtn.style.display = 'none'; }
        if (!isAdmin && adminControls) {
            adminControls.classList.add('hidden');
            adminControls.classList.remove('flex');
        }
        if (!isAdmin && btnMultiSelect) {
            btnMultiSelect.classList.add('hidden');
            btnMultiSelect.classList.remove('flex');
        }
    }
};

function checkAdminCalendarSession(config = null) {
    const headerEl = document.querySelector('header');
    if (headerEl) {
        headerEl.classList.remove('hidden');
        headerEl.style.display = 'block';
        headerEl.style.visibility = 'visible';
    }

    fetch('backend/perfil.php')
    .then(res => res.json())
    .then(data => {
        let isDemo = false;
        let isUserAdmin = false;

        if (data && data.success && data.business) {
            const loggedRuta = (data.business.ruta || '').toLowerCase().trim();
            const currentRuta = (negocioSlug || (config ? config.ruta || config.subdominio : '') || '').toLowerCase().trim();

            const backendIsDemo = (data.business.is_demo === true) || 
                     (data.user && data.user.email && data.user.email.includes('demo')) || 
                     (loggedRuta.startsWith('demo')) || 
                     (config && config.is_demo === true) ||
                     currentRuta.startsWith('demo');

            isDemo = backendIsDemo && (!currentRuta || currentRuta.startsWith('demo'));

            // El usuario autenticado es administrador de su propio negocio
            // Solo se considera vista cliente si está navegando explícitamente la tienda de OTRO negocio
            const isVisitingOtherBusiness = Boolean(currentRuta && loggedRuta && currentRuta !== loggedRuta && !isDemo);
            if (!isVisitingOtherBusiness) {
                isUserAdmin = true;
            }

            if (data.user && (data.user.rol === 'profesional' || data.user.rol_en_local === 'profesional')) {
                const perms = data.user.permisos || {};
                const canCalendario = perms.ver_mi_calendario !== undefined ? (parseInt(perms.ver_mi_calendario) === 1 || perms.ver_mi_calendario === true) : 
                                      (perms.agenda !== undefined ? (parseInt(perms.agenda) === 1 || perms.agenda === true) : true);
                const canVerCalendarioOtros = perms.ver_calendario_otros !== undefined
                    ? (parseInt(perms.ver_calendario_otros) === 1 || perms.ver_calendario_otros === true)
                    : false;

                if (!canCalendario && !canVerCalendarioOtros && !isVisitingOtherBusiness) {
                    sessionStorage.setItem('agendatina_perm_notice', 'No tienes permisos para acceder al calendario.');
                    window.location.href = `${window.getCalendarAppRoot()}dashboard.html`;
                    return;
                }

                if (!canVerCalendarioOtros) {
                    window.currentUserIsProfOnlyOwn = true;
                    window.currentProfOnlyOwnName = data.user.nombre_completo || '';
                    globalSelectedProfessional = window.currentProfOnlyOwnName;
                    adminWeeklySelectedProf = window.currentProfOnlyOwnName;

                    // Ocultar filtro de cambio de profesionales y selector de columnas
                    const filterContainer = document.getElementById('calendarViewFilterContainer');
                    if (filterContainer) filterContainer.style.setProperty('display', 'none', 'important');
                    if (typeof renderAdminWeeklyServices === 'function') renderAdminWeeklyServices();
                    if (typeof renderAdminWeeklyProfs === 'function') renderAdminWeeklyProfs();
                }
            }

            if (isUserAdmin) {
                isAdmin = true;
                isPublicClientSlug = false;
                sessionStorage.setItem('agendatina_session', 'active');
                window.currentBusinessData = data.business;
                const mergedCfg = Object.assign({}, config || window.businessWebConfig || {}, {
                    nombre_fantasia: data.business.nombre_fantasia || (config && config.nombre_fantasia),
                    plan: data.business.plan || (config && config.plan),
                    ruta: data.business.ruta || (config && config.ruta),
                    logo: (data.config && (data.config.logo || data.config.url_logo)) || (config && (config.logo || config.url_logo))
                });
                window.businessWebConfig = mergedCfg;
                config = mergedCfg;
            }
        }

        window._verifiedCalendarAdmin = isUserAdmin;
        window._verifiedCalendarDemo = isDemo;
        if (isUserAdmin) {
            isAdmin = true;
            isPublicClientSlug = false;
            sessionStorage.setItem('agendatina_session', 'active');
            window.syncCalendarNavbarMode(config);
            if (typeof cal_renderCalendar === 'function') cal_renderCalendar();
            if (typeof cal_fetchBookedTimes === 'function') cal_fetchBookedTimes();
            if (typeof renderWeeklyCalendar === 'function') renderWeeklyCalendar();
        } else {
            // Si el usuario no está autenticado y no hay slug de negocio, redirigir solo si el servidor confirmó explícitamente no autenticado
            const isExplicitlyLoggedOut = data && data.success === false && (data.error && (data.error.includes('sesión') || data.error.includes('autentic')));
            if (!negocioSlug && isExplicitlyLoggedOut && sessionStorage.getItem('agendatina_session') !== 'active') {
                window.location.href = `${window.getCalendarAppRoot()}login.html`;
                return;
            }
            if (negocioSlug) {
                isAdmin = false;
                isPublicClientSlug = true;
            }
            window.syncCalendarNavbarMode(config);
        }
    })
    .catch(err => {
        console.warn('⚠️ [Calendario] Consulta de perfil diferida:', err);
        // En caso de error de red transitorio, no expulsar al usuario logueado
        if (sessionStorage.getItem('agendatina_session') === 'active') {
            isAdmin = true;
            window._verifiedCalendarAdmin = true;
        } else if (!negocioSlug) {
            // Mantenerse en la vista sin bucle agresivo de redirección
            isAdmin = false;
        }
        window.syncCalendarNavbarMode(config);
    });
}

// Ocultar pantalla de carga de seguridad tras 250ms para garantizar visibilidad inmediata del calendario y footer
setTimeout(() => {
    const gl = document.getElementById('globalLoader');
    if (gl) {
        gl.classList.add('opacity-0');
        setTimeout(() => gl.classList.add('hidden'), 150);
    }
}, 250);

if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setTimeout(checkAdminCalendarSession, 50);
} else {
    document.addEventListener('DOMContentLoaded', checkAdminCalendarSession);
}