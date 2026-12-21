// backend/js/script.js

// ===== DETECTOR AUTOMÁTICO DE BRAVE / DISPOSITIVOS LENTOS (DESACTIVA EFECTO LAVA -> FONDO LISO) =====
(function initFlatBgDetector() {
    const enableFlatMode = () => {
        try {
            document.documentElement.classList.add('no-lava-mode');
            sessionStorage.setItem('agendatina_no_lava', '1');
        } catch (e) {}
    };

    try {
        if (sessionStorage.getItem('agendatina_no_lava') === '1') {
            document.documentElement.classList.add('no-lava-mode');
        }
        const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const saveData = Boolean(navigator.connection && navigator.connection.saveData);
        const lowMemory = Boolean(navigator.deviceMemory && navigator.deviceMemory <= 4);
        const lowCores = Boolean(navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);
        const uaBrave = /brave/i.test(navigator.userAgent || '') ||
            Boolean(navigator.userAgentData && Array.isArray(navigator.userAgentData.brands) && navigator.userAgentData.brands.some(b => /brave/i.test(b.brand || '')));

        if (reducedMotion || saveData || lowMemory || lowCores || uaBrave) {
            enableFlatMode();
        }
        if (navigator.brave && typeof navigator.brave.isBrave === 'function') {
            navigator.brave.isBrave().then(isBrave => {
                if (isBrave) enableFlatMode();
            }).catch(() => {});
        }
    } catch (e) {}
})();

// Interceptor global de fetch para inyectar token CSRF y deduplicar GETs frecuentes (perfil / guardar_web)
(function () {
    const originalFetch = window.fetch;
    const sharedGetCache = {};
    const CACHEABLE_GET_PATHS = ['backend/perfil.php', 'backend/guardar_web.php'];
    const CACHE_TTL_MS = 4000;

    window.clearSharedGetCache = function () {
        Object.keys(sharedGetCache).forEach(k => delete sharedGetCache[k]);
    };

    window.fetch = function (input, init) {
        init = init || {};
        const method = (init.method || 'GET').toUpperCase();
        const isWrite = ['POST', 'PUT', 'DELETE', 'PATCH'].includes(method);
        const csrfToken = document.cookie.match(/csrf_token=([^;]+)/)?.[1];
        if (isWrite) {
            window.clearSharedGetCache();
            if (csrfToken) {
                init.headers = init.headers || {};
                if (init.headers instanceof Headers) {
                    init.headers.set('X-CSRF-Token', csrfToken);
                } else if (Array.isArray(init.headers)) {
                    init.headers.push(['X-CSRF-Token', csrfToken]);
                } else {
                    init.headers['X-CSRF-Token'] = csrfToken;
                }
            }
            return originalFetch(input, init);
        }

        const urlStr = typeof input === 'string' ? input : (input && input.url ? input.url : '');
        if (method === 'GET' && CACHEABLE_GET_PATHS.includes(urlStr) && !init.cache) {
            const now = Date.now();
            const cached = sharedGetCache[urlStr];
            if (cached && (now - cached.ts) < CACHE_TTL_MS) {
                return cached.promise.then(res => res.clone());
            }
            const reqPromise = originalFetch(input, init).then(res => {
                if (!res.ok) delete sharedGetCache[urlStr];
                return res;
            }).catch(err => {
                delete sharedGetCache[urlStr];
                throw err;
            });
            sharedGetCache[urlStr] = { ts: now, promise: reqPromise };
            return reqPromise.then(res => res.clone());
        }

        return originalFetch(input, init);
    };
})();

// ==========================================
// LÓGICA COMPARTIDA Y UTILIDADES
// ==========================================

window.escapeHtml = function (text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
};
function escapeHtml(text) {
    return window.escapeHtml(text);
}

window.normalizeProfName = function (name) {
    if (!name || typeof name !== 'string') return '';
    return name.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, "");
};

window.isSameProf = function (profA, profB) {
    if (!profA || !profB) return false;
    const a = window.normalizeProfName(profA);
    const b = window.normalizeProfName(profB);
    if (!a || !b) return false;
    if (a === b) return true;

    const aParts = a.split(/\s+/).filter(Boolean);
    const bParts = b.split(/\s+/).filter(Boolean);
    if (aParts.length === 0 || bParts.length === 0) return false;

    if (aParts[0] === bParts[0]) {
        if (aParts.length === 1 || bParts.length === 1) return true;
        return aParts.slice(1).join(' ') === bParts.slice(1).join(' ');
    }
    return false;
};

window.formatProfDisplayNames = function (profsList) {
    if (!Array.isArray(profsList)) return {};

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

        if (firstNameCounts[normFirst] > 1 && parts.length > 1) {
            displayMap[clean] = clean;
        } else {
            displayMap[clean] = firstName;
        }
    });

    return displayMap;
};

window.confirmActionCallback = null;

// Estilos globales para la animación "pop" de los modales
if (!document.getElementById('global-modal-animations')) {
    const style = document.createElement('style');
    style.id = 'global-modal-animations';
    style.innerHTML = `
        @keyframes modalPop {
            0% { opacity: 0; transform: scale(0.85) translateY(15px); }
            60% { opacity: 1; transform: scale(1.03) translateY(-3px); }
            100% { opacity: 1; transform: scale(1) translateY(0); }
        }
        .animate-modal-pop {
            animation: modalPop 0.4s cubic-bezier(0.34, 1.56, 0.64, 1) forwards !important;
        }
    `;
    document.head.appendChild(style);
}

window.openRegisterModal = function (selectedPlan = 'Básico') {
    const modal = document.getElementById('registerModal');
    const content = document.getElementById('registerModalContent');
    if (!modal) return;
    const errorDiv = document.getElementById('registerError');
    if (errorDiv) errorDiv.classList.add('hidden');

    const regPlanEl = document.getElementById('regPlan');
    if (regPlanEl && selectedPlan) {
        const s = selectedPlan.toString().toLowerCase();
        if (s.includes('profesional') || s.includes('inter')) regPlanEl.value = 'Profesional';
        else if (s.includes('premium') || s.includes('prem')) regPlanEl.value = 'Premium';
        else regPlanEl.value = 'Básico';
    }

    modal.classList.remove('hidden');
    modal.classList.add('flex');
    setTimeout(() => { modal.classList.remove('opacity-0'); content.classList.remove('scale-95'); }, 10);
};

window.closeRegisterModal = function () {
    const modal = document.getElementById('registerModal');
    const content = document.getElementById('registerModalContent');
    if (!modal) return;
    modal.classList.add('opacity-0');
    content.classList.add('scale-95');
    setTimeout(() => { modal.classList.add('hidden'); }, 300);
};

window.selectPlan = function (planName) {
    let p = 'Básico';
    if (planName) {
        const s = planName.toString().toLowerCase();
        if (s.includes('profesional') || s.includes('inter')) p = 'Profesional';
        else if (s.includes('premium') || s.includes('prem')) p = 'Premium';
        else p = 'Básico';
    }
    window.location.href = 'registro.html?plan=' + encodeURIComponent(p);
};

window.submitRegister = function (e) {
    e.preventDefault();
    const btn = document.getElementById('btnRegisterSubmit');
    const errorDiv = document.getElementById('registerError');
    const orig = btn.innerHTML;
    errorDiv.classList.add('hidden');
    btn.disabled = true; btn.innerHTML = '<span class="material-symbols-outlined animate-spin text-[20px]">refresh</span> Creando cuenta y cargando agenda demo...';

    const diasChecked = Array.from(document.querySelectorAll('input[name="reg_dias"]:checked')).map(cb => cb.value).join(',');

    const formData = new URLSearchParams({
        nombre_completo: document.getElementById('regNombre').value,
        nombre_fantasia: document.getElementById('regNegocio').value,
        email: document.getElementById('regEmail').value,
        password: document.getElementById('regPassword').value,
        plan: document.getElementById('regPlan') ? document.getElementById('regPlan').value : 'Básico',
        max_profesionales: document.getElementById('regProfs') ? document.getElementById('regProfs').value : '1',
        hora_apertura: document.getElementById('regHoraApertura') ? document.getElementById('regHoraApertura').value : '09:00',
        hora_cierre: document.getElementById('regHoraCierre') ? document.getElementById('regHoraCierre').value : '19:00',
        dias_trabajo: diasChecked || '1,2,3,4,5,6',
        acepta_terminos: document.getElementById('regTerminos').checked ? '1' : '0'
    });

    fetch('backend/registrarse.php', { method: 'POST', body: formData })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                window.location.href = data.redirect || 'dashboard.html';
            } else {
                errorDiv.textContent = data.error || 'Error al crear la cuenta.';
                errorDiv.classList.remove('hidden');
            }
        })
        .catch(() => {
            errorDiv.textContent = 'Error de conexión con el servidor. Por favor reintenta.';
            errorDiv.classList.remove('hidden');
        })
        .finally(() => { btn.disabled = false; btn.innerHTML = orig; });
};

// Listener global para cerrar modales con la tecla Escape (ESC)
document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' || e.key === 'Esc') {
        // 1. Invocar funciones específicas de cierre de modales
        if (typeof window.closeHorariosDetalladosModal === 'function') window.closeHorariosDetalladosModal();
        if (typeof window.closeConfirm === 'function') window.closeConfirm();
        if (typeof window.closeRegisterModal === 'function') window.closeRegisterModal();
        if (typeof window.closePricesModal === 'function') window.closePricesModal();
        if (typeof window.closeClientDetailModal === 'function') window.closeClientDetailModal();
        if (typeof window.closeEditModal === 'function') window.closeEditModal();
        if (typeof window.closeEditInfoModal === 'function') window.closeEditInfoModal();
        if (typeof window.closeNoteModal === 'function') window.closeNoteModal();
        if (typeof window.closeReceiptModal === 'function') window.closeReceiptModal();
        if (typeof window.closeReportErrorModal === 'function') window.closeReportErrorModal();
        if (typeof window.closeContactSuccessModal === 'function') window.closeContactSuccessModal();
        if (typeof window.closeSupportModal === 'function') window.closeSupportModal();
        if (typeof window.closeVerifyEmailModal === 'function') window.closeVerifyEmailModal();
        if (typeof window.closeEditProfeshInfoModal === 'function') window.closeEditProfeshInfoModal();

        // 2. Cierre genérico de cualquier contenedor modal visible en la interfaz
        const openModals = document.querySelectorAll('div[id*="Modal"]:not(.hidden), div[id*="modal"]:not(.hidden), .modal:not(.hidden)');
        openModals.forEach(m => {
            if (m.id === 'suspendedAccountModal') return; // Excluir modal de cuenta suspendida
            m.classList.add('hidden');
            if (m.style.display && m.style.display !== 'none') {
                m.style.display = 'none';
            }
        });
    }
});

window.getFetchErrorMessage = function (err, defaultMsg = 'Error al procesar la solicitud.') {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return 'No tienes conexión a internet. Por favor verifica tu red Wi-Fi o datos móviles e intenta nuevamente.';
    }
    const msg = (err && err.message) ? String(err.message).toLowerCase() : (typeof err === 'string' ? err.toLowerCase() : '');
    if (msg.includes('failed to fetch') || msg.includes('networkerror') || msg.includes('load failed') || msg.includes('error de conexión') || msg.includes('error con el servidor') || (err && err.name === 'TypeError')) {
        return 'No tienes conexión a internet. Verifica tu conexión e intenta nuevamente.';
    }
    return (err && err.message) ? err.message : defaultMsg;
};

window.showToast = function (message, type = 'success', customDuration = null) {
    // Si es un error y no hay conexión a internet o el error es de red/servidor caído, avisar claramente la falta de internet
    if (type === 'error') {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            message = 'No tienes conexión a internet. Por favor verifica tu red Wi-Fi o datos móviles e intenta nuevamente.';
        } else {
            const lowMsg = String(message || '').toLowerCase();
            if (lowMsg.includes('error de conexión') || lowMsg.includes('error con el servidor') || lowMsg.includes('failed to fetch') || lowMsg.includes('networkerror')) {
                message = 'No tienes conexión a internet. Verifica tu conexión e intenta nuevamente.';
            }
        }
    }

    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        container.className = 'fixed bottom-4 left-3 right-3 sm:left-auto sm:bottom-6 sm:right-6 z-[9999] flex flex-col items-stretch sm:items-end gap-2.5 pointer-events-none max-w-[calc(100vw-1.5rem)] sm:max-w-md';
        document.body.appendChild(container);
    }
    const toast = document.createElement('div');
    const bgColor = type === 'success' ? 'bg-green-600' : (type === 'warning' ? 'bg-amber-600' : (type === 'info' ? 'bg-slate-800' : 'bg-red-600'));
    const icon = type === 'success' ? 'check_circle' : (type === 'warning' ? 'warning' : (type === 'info' ? 'info' : 'error'));

    // Si es error se otorga tiempo extendido de 8 segundos para lectura comoda
    const duration = customDuration || (type === 'error' ? 8000 : 4500);

    toast.className = `${bgColor} text-white px-4 py-3 sm:px-5 sm:py-3.5 rounded-2xl shadow-2xl flex items-start sm:items-center justify-between gap-2.5 sm:gap-3 transform transition-all duration-300 translate-y-12 opacity-0 font-medium text-xs sm:text-sm w-full sm:w-auto sm:max-w-md pointer-events-auto border border-white/20 break-words`;
    toast.innerHTML = `
        <div class="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
            <span class="material-symbols-outlined shrink-0 text-[20px] sm:text-[22px] mt-0.5 sm:mt-0">${icon}</span> 
            <span class="leading-snug break-words min-w-0">${message}</span>
        </div>
        <button onclick="this.parentElement.remove()" class="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors shrink-0" title="Cerrar aviso">
            <span class="material-symbols-outlined text-[18px]">close</span>
        </button>
    `;
    container.appendChild(toast);
    requestAnimationFrame(() => toast.classList.remove('translate-y-12', 'opacity-0'));
    setTimeout(() => {
        if (toast && toast.parentElement) {
            toast.classList.add('translate-y-12', 'opacity-0');
            setTimeout(() => toast.remove(), 300);
        }
    }, duration);
};

window.ensureConfirmModal = function () {
    if (!document.getElementById('confirmModal')) {
        const modalHtml = `
            <div id="confirmModal" class="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-[80] hidden flex items-center justify-center p-4 opacity-0 transition-opacity duration-300">
                <div class="bg-white rounded-2xl shadow-2xl border border-slate-200/90 max-w-sm w-full p-6 sm:p-7 transform scale-95 transition-transform duration-300 text-center" id="confirmModalContent">
                    <div id="confirmIconBox" style="background-color: #ffffff;" class="w-14 h-14 bg-white border-2 border-red-200 text-red-600 rounded-full flex items-center justify-center mx-auto mb-4 shadow-sm">
                        <span id="confirmIcon" class="material-symbols-outlined text-2xl">delete</span>
                    </div>
                    <h3 class="text-xl font-bold text-slate-800 mb-2" id="confirmTitle">Confirmar Acción</h3>
                    <p class="text-slate-500 text-xs sm:text-sm mb-6 leading-relaxed" id="confirmMessage">¿Estás seguro de que deseas realizar esta acción?</p>
                    <div class="flex gap-3 justify-center">
                        <button type="button" id="btnCancelConfirm" onclick="closeConfirm()" class="px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors flex-1 cursor-pointer">Cancelar</button>
                        <button type="button" id="btnAcceptConfirm" class="px-4 py-2.5 text-xs sm:text-sm font-bold text-white bg-red-600 hover:bg-red-700 rounded-xl transition-colors flex-1 shadow-2xs cursor-pointer">Aceptar</button>
                    </div>
                </div>
            </div>
        `;
        document.body.insertAdjacentHTML('beforeend', modalHtml);
    }

    const btnAccept = document.getElementById('btnAcceptConfirm');
    if (btnAccept && btnAccept.dataset.confirmBound !== '1') {
        btnAccept.dataset.confirmBound = '1';
        btnAccept.addEventListener('click', async () => {
            if (window.confirmActionCallback) {
                const originalText = btnAccept.textContent;
                btnAccept.disabled = true;
                btnAccept.classList.add('opacity-70', 'cursor-not-allowed');
                btnAccept.innerHTML = '<span class="material-symbols-outlined animate-spin text-[18px] align-middle mr-1">refresh</span> Procesando...';

                try {
                    const result = window.confirmActionCallback();
                    if (result instanceof Promise) await result;
                } catch (e) {
                    console.error('Error:', e);
                } finally {
                    btnAccept.disabled = false;
                    btnAccept.classList.remove('opacity-70', 'cursor-not-allowed');
                    btnAccept.textContent = originalText;
                    closeConfirm();
                }
            } else {
                closeConfirm();
            }
        });
    }
};

window.showConfirm = function (title, message, acceptText, acceptColorClass, callback, extraHtml = '') {
    window.ensureConfirmModal();
    const confirmTitle = document.getElementById('confirmTitle');
    const confirmMessage = document.getElementById('confirmMessage');
    const btnAccept = document.getElementById('btnAcceptConfirm');
    const iconBox = document.getElementById('confirmIconBox');
    const iconEl = document.getElementById('confirmIcon');
    if (!confirmTitle || !confirmMessage || !btnAccept) return;
    confirmTitle.textContent = title;
    confirmMessage.innerHTML = message + extraHtml;
    btnAccept.textContent = acceptText;
    btnAccept.className = `px-4 py-2.5 text-sm font-bold text-white rounded-xl transition-colors flex-1 ${acceptColorClass}`;

    if (iconBox && iconEl) {
        const isPositive = (acceptColorClass && (acceptColorClass.includes('emerald') || acceptColorClass.includes('green'))) || (title && title.toLowerCase().includes('confirmar'));
        const isDestructive = (acceptColorClass && acceptColorClass.includes('red')) || (title && (title.toLowerCase().includes('cancelar') || title.toLowerCase().includes('eliminar') || title.toLowerCase().includes('papelera') || title.toLowerCase().includes('cerrar sesión') || title.toLowerCase().includes('salir')));

        if (isPositive) {
            iconBox.style.backgroundColor = '';
            iconBox.className = 'w-14 h-14 sm:w-16 sm:h-16 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 rounded-full flex items-center justify-center mx-auto mb-4 shadow-sm';
            iconEl.textContent = 'check_circle';
        } else if (isDestructive) {
            iconBox.style.backgroundColor = '#ffffff';
            iconBox.className = 'w-14 h-14 sm:w-16 sm:h-16 bg-white border-2 border-red-200 text-red-600 rounded-full flex items-center justify-center mx-auto mb-4 shadow-sm';
            iconEl.textContent = title && title.toLowerCase().includes('sesión') ? 'logout' : 'delete';
        } else {
            iconBox.style.backgroundColor = '#ffffff';
            iconBox.className = 'w-14 h-14 sm:w-16 sm:h-16 bg-white border-2 border-amber-200 text-amber-600 rounded-full flex items-center justify-center mx-auto mb-4 shadow-sm';
            iconEl.textContent = 'warning';
        }
    }

    window.confirmActionCallback = callback;
    const modal = document.getElementById('confirmModal');
    const content = document.getElementById('confirmModalContent');
    if (modal) modal.classList.remove('hidden');
    setTimeout(() => {
        if (modal) modal.classList.remove('opacity-0');
        if (content) content.classList.remove('scale-95');
        if (content) {
            content.classList.remove('scale-95', 'animate-modal-pop');
            void content.offsetWidth;
            content.classList.add('animate-modal-pop');
        }
    }, 10);
};

window.closeConfirm = function () {
    const modal = document.getElementById('confirmModal');
    const content = document.getElementById('confirmModalContent');
    if (modal) modal.classList.add('opacity-0');
    if (content) content.classList.add('scale-95');
    if (content) {
        content.classList.remove('animate-modal-pop');
        content.classList.add('scale-95');
    }
    setTimeout(() => { if (modal) modal.classList.add('hidden'); }, 300);
};

window.getPendingWaNoticesKey = function () {
    const bizId = (window.currentBusinessData && window.currentBusinessData.id) || 'default';
    return 'agendatina_pending_wa_notices_' + bizId;
};

window.getPendingWaNotices = function () {
    try {
        const raw = localStorage.getItem(window.getPendingWaNoticesKey());
        const arr = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(arr)) return [];
        // Auto-limpiar recordatorios de más de 7 días
        const cutoff = Date.now() - (7 * 24 * 60 * 60 * 1000);
        return arr.filter(item => item && item.id && (!item.createdAt || item.createdAt > cutoff));
    } catch (e) {
        return [];
    }
};

window.savePendingWaNotices = function (list) {
    try {
        localStorage.setItem(window.getPendingWaNoticesKey(), JSON.stringify(Array.isArray(list) ? list : []));
    } catch (e) {}
};

window.addPendingWaNotices = function (items) {
    if (!Array.isArray(items) || items.length === 0) return;
    const current = window.getPendingWaNotices();
    const byId = new Map(current.map(i => [String(i.id), i]));
    items.forEach(item => {
        if (!item || !item.id || !item.waUrl) return;
        byId.set(String(item.id), { ...item, createdAt: Date.now() });
    });
    window.savePendingWaNotices(Array.from(byId.values()));
    window.renderPendingWaNoticesBanner();
};

window.markPendingWaNoticeDone = function (noticeId, openUrl = false) {
    const current = window.getPendingWaNotices();
    const found = current.find(i => String(i.id) === String(noticeId));
    if (openUrl && found && found.waUrl) {
        window.open(found.waUrl, '_blank');
    }
    const updated = current.filter(i => String(i.id) !== String(noticeId));
    window.savePendingWaNotices(updated);
    window.renderPendingWaNoticesBanner();
};

window.renderPendingWaNoticesBanner = function () {
    const existing = document.getElementById('pendingWaNoticesBanner');
    const isAdminPage = !!(document.getElementById('adminWeeklyView') || document.getElementById('adminControls') || document.getElementById('lista-pendientes') || document.getElementById('dashGreeting'));
    if (!isAdminPage) {
        if (existing) existing.remove();
        return;
    }

    const pending = window.getPendingWaNotices();
    if (pending.length === 0) {
        if (existing) existing.remove();
        return;
    }

    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    let banner = existing;
    if (!banner) {
        banner = document.createElement('div');
        banner.id = 'pendingWaNoticesBanner';
        banner.className = 'fixed bottom-4 right-4 z-[9500] w-[calc(100%-2rem)] max-w-md bg-white dark:bg-slate-900 border-2 border-amber-400 dark:border-amber-600 rounded-2xl shadow-2xl overflow-hidden animate-in fade-in duration-300';
        document.body.appendChild(banner);
    }

    const itemsHtml = pending.map(item => `
        <div class="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60">
            <div class="min-w-0 flex-1">
                <p class="font-bold text-slate-900 dark:text-white text-xs sm:text-sm truncate">${esc(item.nombre)}</p>
                <p class="text-[11px] text-slate-600 dark:text-slate-400 truncate">${esc(item.servicio || 'Turno')} · ${esc(item.fecha)} ${esc(item.hora)} hs</p>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
                <button type="button" onclick="window.markPendingWaNoticeDone('${esc(item.id)}', true)" class="bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg flex items-center gap-1 shadow-2xs transition-colors cursor-pointer" title="Abrir WhatsApp para avisar">
                    <span class="material-symbols-outlined text-[14px]">chat</span> Avisar
                </button>
                <button type="button" onclick="window.markPendingWaNoticeDone('${esc(item.id)}', false)" class="bg-white dark:bg-slate-800 hover:bg-slate-100 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-[11px] font-bold px-2 py-1.5 rounded-lg transition-colors cursor-pointer" title="Marcar como ya avisado">
                    Ya avisé
                </button>
            </div>
        </div>
    `).join('');

    banner.innerHTML = `
        <div class="px-4 py-3 bg-amber-500 text-white flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
                <span class="material-symbols-outlined text-[20px] shrink-0">notifications_active</span>
                <p class="text-xs sm:text-sm font-extrabold truncate">Falta avisar cancelación (${pending.length})</p>
            </div>
            <span class="text-[10px] font-bold bg-white/20 px-2 py-0.5 rounded-full shrink-0">Pendiente</span>
        </div>
        <div class="p-3 space-y-2 max-h-56 overflow-y-auto custom-scrollbar">
            ${itemsHtml}
        </div>
    `;
};

document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        if (typeof window.renderPendingWaNoticesBanner === 'function') {
            window.renderPendingWaNoticesBanner();
        }
    }, 900);
});

window.showConfirmWhatsAppQueueModal = function (confirmedTurno, rejectedList = []) {
    const existing = document.getElementById('confirmWhatsAppQueueModal');
    if (existing) existing.remove();

    const negocio = (window.currentBusinessData && (window.currentBusinessData.nombre_fantasia || window.currentBusinessData.nombre_negocio)) || 'nuestro local';
    const formatDateDisplay = (fStr) => {
        const parts = String(fStr || '').split('-');
        return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : (fStr || '');
    };
    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    const confNombre = (confirmedTurno && confirmedTurno.nombre) || 'el cliente';
    const confCel = String((confirmedTurno && (confirmedTurno.celular || confirmedTurno.cliente_celular)) || '').replace(/\D/g, '');
    const confFecha = formatDateDisplay(confirmedTurno && confirmedTurno.fecha);
    const confHora = String((confirmedTurno && confirmedTurno.hora) || '').substring(0, 5);
    const confServ = (confirmedTurno && confirmedTurno.servicio) || 'tu turno';
    const confMsg = `Hola ${confNombre}, te confirmamos tu turno en ${negocio} para el ${confFecha} a las ${confHora} hs (${confServ}). ¡Te esperamos!`;
    const confUrl = confCel ? `https://wa.me/${confCel}?text=${encodeURIComponent(confMsg)}` : '';

    const rejectedItems = Array.isArray(rejectedList) ? rejectedList : [];
    const noticesToPersist = [];

    const rejectedHtml = rejectedItems.map((r) => {
        const rId = String(r.id || Math.random().toString(36).slice(2));
        const rNombre = r.nombre || 'Cliente';
        const rCel = String(r.celular || '').replace(/\D/g, '');
        const rFecha = formatDateDisplay(r.fecha || (confirmedTurno && confirmedTurno.fecha));
        const rHora = String(r.hora || confHora).substring(0, 5);
        const rServ = r.servicio || confServ;
        const rMsg = `Hola ${rNombre}, lamentamos avisarte que el turno del ${rFecha} a las ${rHora} hs para ${rServ} en ${negocio} ya no está disponible porque otra persona justo lo reservó antes. Si querés, podés elegir otro horario disponible en nuestro calendario. ¡Gracias!`;
        const rUrl = rCel ? `https://wa.me/${rCel}?text=${encodeURIComponent(rMsg)}` : '';
        if (rUrl) {
            noticesToPersist.push({
                id: rId,
                nombre: rNombre,
                fecha: rFecha,
                hora: rHora,
                servicio: rServ,
                waUrl: rUrl
            });
        }
        return `
            <div class="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-800/60" data-wa-row-id="${esc(rId)}">
                <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <span data-wa-status-pill="1" class="text-[10px] font-black uppercase px-1.5 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-200">Falta avisar</span>
                        <p class="font-bold text-slate-900 dark:text-white text-sm truncate">${esc(rNombre)}</p>
                    </div>
                    <p class="text-xs text-slate-600 dark:text-slate-400 mt-0.5 truncate">${esc(rServ)} · ${rFecha} ${rHora} hs</p>
                </div>
                ${rUrl ? `
                    <button type="button" data-wa-required="1" data-wa-sent="0" data-wa-client-name="${esc(rNombre)}" data-notice-id="${esc(rId)}" data-wa-url="${esc(rUrl)}" onclick="window.openWaQueueNotice(this)" class="shrink-0 bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold px-3.5 py-2 rounded-xl transition-all flex items-center gap-1.5 shadow-sm cursor-pointer">
                        <span class="material-symbols-outlined text-[16px]">chat</span>
                        <span>Avisar a ${esc(rNombre.split(' ')[0])}</span>
                    </button>
                ` : `<span class="text-[11px] font-semibold text-slate-400 shrink-0">Sin celular</span>`}
            </div>
        `;
    }).join('');

    if (noticesToPersist.length > 0) {
        window.addPendingWaNotices(noticesToPersist);
    }

    const modal = document.createElement('div');
    modal.id = 'confirmWhatsAppQueueModal';
    modal.className = 'fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/55 backdrop-blur-sm p-4 animate-in fade-in duration-200';
    modal.innerHTML = `
        <div class="bg-white dark:bg-slate-900 w-full max-w-lg rounded-3xl shadow-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            <div class="p-5 sm:p-6 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3">
                <div class="flex items-center gap-3">
                    <div class="w-11 h-11 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center shrink-0">
                        <span class="material-symbols-outlined text-[24px]">check_circle</span>
                    </div>
                    <div>
                        <h3 class="font-bold text-slate-900 dark:text-white text-base sm:text-lg leading-tight">¡Turno confirmado!</h3>
                        <p class="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">${rejectedItems.length > 0 ? 'Avisá al cliente confirmado y a quienes solicitaron el mismo horario.' : 'Podés avisarle por WhatsApp que su turno fue confirmado.'}</p>
                    </div>
                </div>
                <button type="button" onclick="window.tryCloseConfirmWhatsAppQueueModal()" class="w-8 h-8 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer">
                    <span class="material-symbols-outlined text-[20px]">close</span>
                </button>
            </div>
            <div class="p-5 sm:p-6 space-y-4 max-h-[70vh] overflow-y-auto custom-scrollbar">
                <div>
                    <p class="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-2">1. Avisar confirmación</p>
                    <div class="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-emerald-50/90 dark:bg-emerald-950/35 border border-emerald-200/80 dark:border-emerald-800/60">
                        <div class="min-w-0 flex-1">
                            <div class="flex items-center gap-1.5">
                                <span data-wa-status-pill="1" class="text-[10px] font-black uppercase px-1.5 py-0.5 rounded-md bg-emerald-200/80 text-emerald-900">Confirmado</span>
                                <p class="font-bold text-slate-900 dark:text-white text-sm truncate">${esc(confNombre)}</p>
                            </div>
                            <p class="text-xs text-slate-600 dark:text-slate-400 mt-0.5 truncate">${esc(confServ)} · ${confFecha} ${confHora} hs</p>
                        </div>
                        ${confUrl ? `
                            <button type="button" data-wa-sent="0" data-wa-url="${esc(confUrl)}" onclick="window.openWaQueueNotice(this)" class="shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3.5 py-2 rounded-xl transition-all flex items-center gap-1.5 shadow-sm cursor-pointer">
                                <span class="material-symbols-outlined text-[16px]">chat</span>
                                <span>Avisar a ${esc(confNombre.split(' ')[0])}</span>
                            </button>
                        ` : `<span class="text-[11px] font-semibold text-slate-400 shrink-0">Sin celular</span>`}
                    </div>
                </div>
                ${rejectedItems.length > 0 ? `
                    <div>
                        <p class="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 mb-2">2. Avisar que el horario ya fue reservado antes (${rejectedItems.length})</p>
                        <div class="space-y-2.5">${rejectedHtml}</div>
                    </div>
                ` : ''}
                <div id="waQueueCloseWarning" class="hidden p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 space-y-2.5">
                    <p id="waQueueCloseWarningText" class="text-xs font-bold text-rose-800 dark:text-rose-200 leading-snug"></p>
                    <div class="flex items-center justify-end gap-2 flex-wrap">
                        <button type="button" onclick="document.getElementById('waQueueCloseWarning')?.classList.add('hidden')" class="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-700 text-rose-700 dark:text-rose-200 text-xs font-bold cursor-pointer">Quedarme y avisar</button>
                        <button type="button" onclick="document.getElementById('confirmWhatsAppQueueModal')?.remove()" class="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer">Salir (me lo recordará después)</button>
                    </div>
                </div>
            </div>
            <div class="px-5 py-4 sm:px-6 bg-slate-50/80 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <span id="waQueuePendingHint" class="text-[11px] font-semibold text-amber-700 dark:text-amber-300">${noticesToPersist.length > 0 ? `Falta avisar a ${noticesToPersist.length} ${noticesToPersist.length === 1 ? 'persona' : 'personas'}` : ''}</span>
                <button type="button" onclick="window.tryCloseConfirmWhatsAppQueueModal()" class="px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs sm:text-sm font-bold hover:opacity-90 transition-all cursor-pointer">Listo</button>
            </div>
        </div>
    `;
    modal.addEventListener('click', (ev) => {
        if (ev.target === modal) window.tryCloseConfirmWhatsAppQueueModal();
    });
    document.body.appendChild(modal);
};

window.tryCloseConfirmWhatsAppQueueModal = function () {
    const modal = document.getElementById('confirmWhatsAppQueueModal');
    if (!modal) return;
    const pendingBtns = Array.from(modal.querySelectorAll('button[data-wa-required="1"][data-wa-sent="0"]'));
    if (pendingBtns.length === 0) {
        modal.remove();
        return;
    }
    const names = pendingBtns.map(b => b.getAttribute('data-wa-client-name') || 'el cliente').join(', ');
    const warnBox = document.getElementById('waQueueCloseWarning');
    const warnTxt = document.getElementById('waQueueCloseWarningText');
    if (warnBox && warnTxt) {
        warnTxt.textContent = `⚠️ Todavía no le avisaste a ${names} que su turno se canceló porque otra persona lo reservó antes. Si salís ahora, te dejaremos un recordatorio visible en pantalla.`;
        warnBox.classList.remove('hidden');
        warnBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
};

window.openWaQueueNotice = function (btn) {
    if (!btn) return;
    const url = btn.getAttribute('data-wa-url');
    if (url) window.open(url, '_blank');
    btn.setAttribute('data-wa-sent', '1');
    btn.classList.remove('bg-emerald-600', 'hover:bg-emerald-700', 'bg-amber-500', 'hover:bg-amber-600');
    btn.classList.add('bg-emerald-100', 'text-emerald-800', 'dark:bg-emerald-950/60', 'dark:text-emerald-300');
    const spanTxt = btn.querySelector('span:last-child');
    if (spanTxt) spanTxt.textContent = 'Avisado ✓';

    const row = btn.closest('[data-wa-row-id]');
    if (row) {
        const pill = row.querySelector('[data-wa-status-pill="1"]');
        if (pill) {
            pill.className = 'text-[10px] font-black uppercase px-1.5 py-0.5 rounded-md bg-emerald-200/80 text-emerald-900';
            pill.textContent = 'Avisado ✓';
        }
    }

    const noticeId = btn.getAttribute('data-notice-id');
    if (noticeId) {
        window.markPendingWaNoticeDone(noticeId, false);
    }

    const modal = document.getElementById('confirmWhatsAppQueueModal');
    if (modal) {
        const remaining = modal.querySelectorAll('button[data-wa-required="1"][data-wa-sent="0"]').length;
        const hintEl = document.getElementById('waQueuePendingHint');
        if (hintEl) {
            hintEl.textContent = remaining > 0
                ? `Falta avisar a ${remaining} ${remaining === 1 ? 'persona' : 'personas'}`
                : '✓ Todos los avisos fueron enviados';
            if (remaining === 0) {
                hintEl.className = 'text-[11px] font-bold text-emerald-600 dark:text-emerald-400';
                document.getElementById('waQueueCloseWarning')?.classList.add('hidden');
            }
        }
    }
};

window.confirmarTurnoAdmin = function (id) {
    // Verificar si el turno está en el pasado
    let targetTurno = null;
    if (Array.isArray(window.agendaData)) {
        targetTurno = window.agendaData.find(t => t.id == id);
    }
    if (!targetTurno && Array.isArray(window.allAppointments)) {
        targetTurno = window.allAppointments.find(t => t.id == id);
    }

    if (targetTurno) {
        const tDate = new Date(targetTurno.fecha.replace(/-/g, '/') + ' ' + targetTurno.hora);
        const now = new Date();
        if (tDate < now) {
            showConfirm('Turno Antiguo', 'Este turno es del pasado y no se puede confirmar. ¿Deseas enviarlo a la papelera?', 'Sí, enviar a Papelera', 'bg-red-500 hover:bg-red-600', () => {
                window.cancelarTurnoAdmin(id, true);
            });
            return;
        }
    }

    showConfirm('Confirmar Turno', '¿Agendar y confirmar este turno? Aparecerá como ocupado para los clientes.', 'Confirmar Turno', 'bg-emerald-600 hover:bg-emerald-700', () => {
        return fetch('backend/confirmar_turno.php', { method: 'POST', body: new URLSearchParams({ id: id }) })
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    showToast('Turno confirmado exitosamente', 'success');
                    const rechazados = Array.isArray(data.otros_pendientes_rechazados) ? data.otros_pendientes_rechazados : [];
                    if (rechazados.length > 0) {
                        const rejIds = new Set(rechazados.map(r => String(r.id)));
                        if (Array.isArray(window.agendaData)) {
                            window.agendaData = window.agendaData.filter(t => !rejIds.has(String(t.id)));
                        }
                        if (typeof allAppointments !== 'undefined' && Array.isArray(allAppointments)) {
                            allAppointments = allAppointments.filter(t => !rejIds.has(String(t.id)));
                        }
                        rejIds.forEach(rid => {
                            const domEl = document.getElementById('turno-' + rid);
                            if (domEl) domEl.remove();
                        });
                    }
                    if (typeof window.closeWeeklySlotQueuePanel === 'function') window.closeWeeklySlotQueuePanel();
                    if (typeof window.refreshCalendarData === 'function') window.refreshCalendarData();
                    if (typeof window.cargarAgenda === 'function') window.cargarAgenda();

                    if (data.turno && (data.turno.celular || rechazados.length > 0)) {
                        setTimeout(() => {
                            window.showConfirmWhatsAppQueueModal(data.turno, rechazados);
                        }, 350);
                    }
                } else {
                    showToast(data.error || 'No se pudo confirmar el turno.', 'error');
                }
            }).catch(() => showToast('Error de conexión', 'error'));
    });
};

window.cancelarTurnoAdmin = function (id, skipConfirm = false) {
    const doCancel = () => {
        const targetTurno = (window.agendaData || []).find(t => t.id == id) ||
            ((typeof allAppointments !== 'undefined' && Array.isArray(allAppointments)) ? allAppointments.find(t => t.id == id) : null);
        return fetch('backend/cancelar_turno.php', { method: 'POST', body: new URLSearchParams({ id: id }) })
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    showToast('Turno movido a la papelera exitosamente', 'success');
                    localStorage.setItem('agendatina_unread_trash', 'true');

                    if (Array.isArray(window.agendaData)) {
                        const idxAg = window.agendaData.findIndex(t => String(t.id) === String(id));
                        if (idxAg !== -1) window.agendaData[idxAg].estado = 'eliminado';
                    }
                    if (typeof allAppointments !== 'undefined' && Array.isArray(allAppointments)) {
                        allAppointments = allAppointments.filter(t => String(t.id) !== String(id));
                    }
                    const domTurnoEl = document.getElementById('turno-' + id);
                    if (domTurnoEl) domTurnoEl.remove();

                    // Abrir notificación por WhatsApp al cliente si hay celular disponible
                    if (targetTurno) {
                        const rawCel = targetTurno.cliente_celular || targetTurno.celular || '';
                        const cel = rawCel.replace(/\D/g, '');
                        const clientName = targetTurno.cliente_nombre || (targetTurno.nombre + ' ' + (targetTurno.apellido || '')) || 'Cliente';
                        const servicio = targetTurno.servicio || 'tu servicio';
                        const fParts = (targetTurno.fecha || '').split('-');
                        const fDisplay = fParts.length === 3 ? `${fParts[2]}/${fParts[1]}/${fParts[0]}` : targetTurno.fecha;
                        const text = encodeURIComponent(`Hola ${clientName}, te informamos que tu turno para ${servicio} el día ${fDisplay} a las ${targetTurno.hora} hs ha sido cancelado.`);
                        if (cel) {
                            window.open(`https://wa.me/${cel}?text=${text}`, '_blank');
                        }
                    }

                    if (typeof window.refreshCalendarData === 'function') window.refreshCalendarData();
                    if (typeof window.cargarAgenda === 'function') window.cargarAgenda(true);
                } else {
                    showToast(data.error || 'No se pudo cancelar el turno.', 'error');
                }
            }).catch(() => showToast('Error de conexión', 'error'));
    };

    if (skipConfirm) {
        return doCancel();
    } else {
        showConfirm('Cancelar Turno', '¿Seguro que deseas cancelar y enviar este turno a la papelera?', 'Sí, Cancelar', 'bg-red-500 hover:bg-red-600', doCancel);
    }
};

window.ensureServicesLoaded = function () {
    if (window.services && window.services.length > 0) {
        return Promise.resolve(window.services);
    }
    return fetch('backend/gestionar_servicios.php' + (typeof window.negocioSlug !== 'undefined' && window.negocioSlug ? `?n=${window.negocioSlug}` : ''))
        .then(res => res.json())
        .then(servData => {
            if (Array.isArray(servData)) {
                window.services = servData;
            }
            return window.services || [];
        })
        .catch(() => window.services || []);
};

window.isTurnoAsistido = function (t) {
    if (!t) return false;
    // Si fue explícitamente marcado como que NO asistió:
    if (parseInt(t.no_asistio) === 1 || t.no_asistio === 'si' || t.no_asistio === true) {
        return false;
    }
    // Si fue marcado explícitamente como que asistió o estado asistio/atendido:
    if (parseInt(t.asistio) === 1 || t.asistio === 'si' || t.asistio === true || t.estado === 'atendido' || t.estado === 'asistio') {
        return true;
    }
    // REGLA: Si el turno está confirmado (o no cancelado/eliminado/bloqueado) y su fecha y hora ya pasaron:
    // Se considera automáticamente que asistió para las estadísticas y visualización.
    const isConfirmado = (t.estado === 'confirmado' || !t.estado || t.estado === 'pendiente_confirmado');
    if (!isConfirmado) return false;

    const todayStr = new Date().toISOString().split('T')[0];
    const nowTime = new Date().toTimeString().substring(0, 5);
    const esPasado = (t.fecha < todayStr) || (t.fecha === todayStr && (t.hora ? t.hora.substring(0, 5) <= nowTime : false));
    return esPasado;
};

window.openEditTurnoModal = function (id) {
    // 1. Obtener datos del turno
    let turno = null;
    if (Array.isArray(window.agendaData)) {
        turno = window.agendaData.find(t => t.id == id);
    }
    if (!turno && Array.isArray(window.allAppointments)) {
        turno = window.allAppointments.find(t => t.id == id);
    }

    if (!turno) {
        showToast('No se encontraron los datos del turno.', 'error');
        return;
    }

    // Determinar si el turno está en el pasado (historial)
    const tDate = new Date(turno.fecha.replace(/-/g, '/') + ' ' + turno.hora);
    const now = new Date();
    const isPast = tDate < now;

    // 2. Asegurar que el modal existe en el DOM
    let modal = document.getElementById('editTurnoModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'editTurnoModal';
        modal.className = 'fixed inset-0 bg-slate-900/55 backdrop-blur-md z-[250] hidden flex items-center justify-center p-3 sm:p-5 opacity-0 transition-opacity duration-300 overflow-y-auto';
        modal.addEventListener('click', function (ev) {
            if (ev.target === modal) window.closeEditTurnoModal();
        });
        modal.innerHTML = `
            <div class="bg-white dark:bg-slate-900 rounded-[28px] shadow-[0_24px_60px_-15px_rgba(15,23,42,0.3)] border border-slate-200/80 dark:border-slate-700/80 max-w-xl w-full overflow-hidden transform scale-95 transition-transform duration-300 flex flex-col max-h-[90vh] my-auto" id="editTurnoModalContent">
                <!-- Cabecera moderna con avatar, resumen y estado -->
                <div class="px-5 sm:px-6 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
                    <div class="flex items-start justify-between gap-3">
                        <div class="flex items-center gap-3.5 min-w-0">
                            <div id="editModalClientAvatar" class="w-12 h-12 rounded-2xl flex items-center justify-center font-extrabold text-base shrink-0 shadow-xs" style="background-color: color-mix(in srgb, var(--color-primario, #D11149) 12%, #ffffff); color: var(--color-primario, #D11149);">
                                --
                            </div>
                            <div class="min-w-0">
                                <div class="flex items-center gap-2 flex-wrap">
                                    <h2 class="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white tracking-tight truncate leading-tight" id="editModalTitleText">
                                        Gestionar Turno
                                    </h2>
                                    <span id="editModalStatusPill" class="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">Confirmado</span>
                                </div>
                                <p id="editModalSubtitleText" class="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5 truncate capitalize">Detalles de la reserva</p>
                            </div>
                        </div>
                        <button type="button" onclick="window.closeEditTurnoModal()" class="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-800 dark:text-slate-300 flex items-center justify-center transition-colors shrink-0 cursor-pointer" title="Cerrar">
                            <span class="material-symbols-outlined text-[20px]">close</span>
                        </button>
                    </div>

                    <!-- Barra de acciones rápidas -->
                    <div id="editModalQuickActions" class="flex items-center gap-2 mt-3.5 flex-wrap">
                        <button type="button" id="btnEditModalWhatsApp" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 text-xs font-bold transition-colors cursor-pointer">
                            <span class="material-symbols-outlined text-[15px]">chat</span> WhatsApp
                        </button>
                        <button type="button" id="btnEditModalRecordar" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200/80 text-xs font-bold transition-colors cursor-pointer">
                            <span class="material-symbols-outlined text-[15px]">notifications_active</span> Recordar
                        </button>
                        <button type="button" id="btnEditModalEliminar" class="ml-auto inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-red-50 hover:bg-red-100 text-red-600 border border-red-200/80 text-xs font-bold transition-colors cursor-pointer">
                            <span class="material-symbols-outlined text-[15px]">delete</span> Eliminar
                        </button>
                    </div>
                </div>

                <!-- Cuerpo scrolleable con secciones agrupadas -->
                <form id="editTurnoForm" class="flex flex-col flex-1 min-h-0">
                    <input type="hidden" id="editTurnoId" name="id">

                    <div class="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1 custom-scrollbar bg-slate-50/60 dark:bg-slate-950/30">
                        <div id="pastTurnoAlert" class="p-3.5 rounded-2xl bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/90 dark:border-slate-700 flex items-start gap-2.5 text-xs hidden">
                            <span class="material-symbols-outlined text-[18px] text-slate-500 shrink-0 mt-0.5">history</span>
                            <div>
                                <p class="font-extrabold text-slate-700 dark:text-slate-200">Turno en el Historial</p>
                                <p class="text-slate-500 dark:text-slate-400 mt-0.5">Este turno ya transcurrió. Podés actualizar la asistencia, editar notas o enviarlo a la papelera.</p>
                            </div>
                        </div>

                        <div id="pendingTurnoBanner" class="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 hidden space-y-2.5">
                            <div class="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                                <span class="material-symbols-outlined text-[18px] text-amber-600 shrink-0 mt-0.5">hourglass_top</span>
                                <div>
                                    <p class="font-extrabold">Solicitud pendiente de confirmación</p>
                                    <p class="text-[11px] opacity-90">Confirmá este turno para sumarlo a tu agenda o rechazalo para liberar el horario.</p>
                                </div>
                            </div>
                            <div class="flex items-center gap-2">
                                <button type="button" id="btnModalConfirmarPendiente" class="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs py-2.5 px-3 rounded-xl transition-colors flex items-center justify-center gap-1.5 shadow-xs cursor-pointer">
                                    <span class="material-symbols-outlined text-[16px]">check_circle</span> Confirmar Turno
                                </button>
                                <button type="button" id="btnModalCancelarPendiente" class="bg-rose-100 hover:bg-rose-200 dark:bg-rose-950/60 dark:hover:bg-rose-900/80 text-rose-700 dark:text-rose-300 font-extrabold text-xs py-2.5 px-3 rounded-xl transition-colors flex items-center justify-center gap-1 cursor-pointer">
                                    <span class="material-symbols-outlined text-[16px]">delete</span> Rechazar
                                </button>
                            </div>
                        </div>

                        <!-- Sección 1: Datos del Cliente -->
                        <div class="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3">
                            <div class="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                                <span class="material-symbols-outlined text-[15px]">person</span>
                                <span>Datos del cliente</span>
                            </div>
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label class="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1 ml-0.5">Nombre</label>
                                    <input type="text" id="editTurnoNombre" name="nombre" required class="w-full bg-slate-50/70 dark:bg-slate-800/70 focus:bg-white dark:focus:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none text-sm font-semibold text-slate-800 dark:text-slate-100 transition-all">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1 ml-0.5">Apellido</label>
                                    <input type="text" id="editTurnoApellido" name="apellido" class="w-full bg-slate-50/70 dark:bg-slate-800/70 focus:bg-white dark:focus:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none text-sm font-semibold text-slate-800 dark:text-slate-100 transition-all">
                                </div>
                                <div class="sm:col-span-2">
                                    <label class="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1 ml-0.5">WhatsApp / Celular</label>
                                    <input type="text" id="editTurnoCelular" name="celular" required class="w-full bg-slate-50/70 dark:bg-slate-800/70 focus:bg-white dark:focus:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none text-sm font-semibold text-slate-800 dark:text-slate-100 transition-all">
                                </div>
                            </div>
                        </div>

                        <!-- Sección 2: Fecha, Hora y Servicio -->
                        <div class="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3">
                            <div class="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                                <span class="material-symbols-outlined text-[15px]">calendar_month</span>
                                <span>Reserva y servicio</span>
                            </div>
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label class="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1 ml-0.5">Fecha</label>
                                    <input type="date" id="editTurnoFecha" name="fecha" required class="w-full bg-slate-50/70 dark:bg-slate-800/70 focus:bg-white dark:focus:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none text-sm font-semibold text-slate-800 dark:text-slate-100 transition-all">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1 ml-0.5">Hora</label>
                                    <input type="time" id="editTurnoHora" name="hora" required class="w-full bg-slate-50/70 dark:bg-slate-800/70 focus:bg-white dark:focus:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none text-sm font-semibold text-slate-800 dark:text-slate-100 transition-all">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1 ml-0.5">Servicio</label>
                                    <select id="editTurnoServicio" name="servicio" required class="w-full bg-slate-50/70 dark:bg-slate-800/70 focus:bg-white dark:focus:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none text-sm font-semibold text-slate-800 dark:text-slate-100 transition-all">
                                    </select>
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1 ml-0.5">Profesional</label>
                                    <select id="editTurnoProfesional" name="profesional" required class="w-full bg-slate-50/70 dark:bg-slate-800/70 focus:bg-white dark:focus:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none text-sm font-semibold text-slate-800 dark:text-slate-100 transition-all">
                                    </select>
                                </div>
                            </div>
                        </div>

                        <!-- Sección 3: Asistencia y Notas -->
                        <div class="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3">
                            <div class="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                                <span class="material-symbols-outlined text-[15px]">fact_check</span>
                                <span>Seguimiento interno</span>
                            </div>
                            <div>
                                <label class="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1 ml-0.5">Asistencia al turno</label>
                                <select id="editTurnoAsistio" name="asistio" class="w-full bg-slate-50/70 dark:bg-slate-800/70 focus:bg-white dark:focus:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none text-sm font-bold text-slate-800 dark:text-slate-100 transition-all">
                                    <option value="1">✓ Sí Asistió</option>
                                    <option value="0">✕ No Asistió</option>
                                </select>
                            </div>
                            <div>
                                <label class="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1 ml-0.5">Notas internas (solo visibles para tu equipo)</label>
                                <textarea id="editTurnoNotas" name="notas" rows="2" class="w-full bg-slate-50/70 dark:bg-slate-800/70 focus:bg-white dark:focus:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none text-sm text-slate-700 dark:text-slate-200 resize-none transition-all" placeholder="Ej: preferencias del cliente, observaciones, recordatorios..."></textarea>
                            </div>
                        </div>
                    </div>

                    <!-- Footer fijo limpio -->
                    <div class="px-5 sm:px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-end gap-2.5 shrink-0">
                        <button type="button" onclick="window.closeEditTurnoModal()" class="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold text-xs sm:text-sm transition-colors cursor-pointer">
                            Cancelar
                        </button>
                        <button type="submit" class="flex-1 sm:flex-none px-6 py-2.5 rounded-xl text-white font-extrabold text-xs sm:text-sm transition-all flex items-center justify-center gap-1.5 shadow-md hover:opacity-95 active:scale-[0.99] cursor-pointer" style="background-color: var(--color-botones, var(--color-primario, #D11149));">
                            <span class="material-symbols-outlined text-[18px]">check</span>
                            <span>Guardar Cambios</span>
                        </button>
                    </div>
                </form>
            </div>
        `;
        document.body.appendChild(modal);

        // Registrar evento submit
        document.getElementById('editTurnoForm').addEventListener('submit', function (e) {
            e.preventDefault();
            const submitBtn = e.target.querySelector('button[type="submit"]');
            const originalText = submitBtn.innerHTML;
            submitBtn.disabled = true;
            submitBtn.innerHTML = 'Guardando...';

            const formData = new FormData(this);
            fetch('backend/editar_turno.php', {
                method: 'POST',
                body: new URLSearchParams(formData)
            })
                .then(res => res.json())
                .then(data => {
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = originalText;
                    if (data.success) {
                        showToast('Turno y asistencia modificados correctamente', 'success');
                        window.closeEditTurnoModal();
                        if (typeof window.refreshCalendarData === 'function') window.refreshCalendarData();
                        if (typeof window.cargarAgenda === 'function') window.cargarAgenda();
                        if (typeof window.loadStatistics === 'function') window.loadStatistics();
                    } else {
                        showToast(data.error || 'Error al modificar el turno', 'error');
                    }
                })
                .catch(() => {
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = originalText;
                    showToast('Error de conexión', 'error');
                });
        });
    }

    // 3. Cargar opciones de servicios y profesionales
    window.ensureServicesLoaded().then(servs => {
        const servSelect = document.getElementById('editTurnoServicio');
        servSelect.innerHTML = '';

        // Servicios únicos (mostrando siempre la duración)
        const uniqueServNames = [...new Set(servs.map(s => s.nombre))];
        uniqueServNames.forEach(s => {
            const matchS = servs.find(item => item.nombre === s);
            const durMin = parseInt(matchS?.duracion || matchS?.duracion_minutos || 0, 10) || 0;
            const durFmt = durMin > 0 ? (durMin >= 60 ? (durMin % 60 === 0 ? `${durMin / 60} h` : `${Math.floor(durMin / 60)} h ${durMin % 60} min`) : `${durMin} min`) : '';
            const label = durFmt ? `${s} (${durFmt})` : s;
            const selected = s === turno.servicio ? 'selected' : '';
            servSelect.innerHTML += `<option value="${s}" ${selected}>${label}</option>`;
        });

        // Profesionales
        const profSelect = document.getElementById('editTurnoProfesional');
        profSelect.innerHTML = '<option value="Cualquiera (Sin preferencia)">Cualquiera (Sin preferencia)</option>';
        const uniqueProfs = [...new Set(servs.map(s => s.profesional).filter(p => p && p.trim() !== '' && p.toLowerCase().trim() !== 'dueño principal'))];
        uniqueProfs.forEach(p => {
            const selected = p === turno.profesional ? 'selected' : '';
            profSelect.innerHTML += `<option value="${p}" ${selected}>${p}</option>`;
        });

        // Asegurar que si el select se renderiza de forma asíncrona, se mantenga deshabilitado
        if (isPast) {
            if (servSelect) { servSelect.disabled = true; servSelect.classList.add('bg-slate-100', 'opacity-70', 'pointer-events-none'); }
            if (profSelect) { profSelect.disabled = true; profSelect.classList.add('bg-slate-100', 'opacity-70', 'pointer-events-none'); }
        } else {
            if (servSelect) { servSelect.disabled = false; servSelect.classList.remove('bg-slate-100', 'opacity-70', 'pointer-events-none'); }
            if (profSelect) { profSelect.disabled = false; profSelect.classList.remove('bg-slate-100', 'opacity-70', 'pointer-events-none'); }
        }
    });

    // 4. Poblar datos
    let nombre = turno.nombre || '';
    let apellido = turno.apellido || '';
    if (!nombre && turno.cliente_nombre) {
        const parts = turno.cliente_nombre.trim().split(/\s+/);
        nombre = parts[0] || '';
        apellido = parts.slice(1).join(' ') || '';
    }

    document.getElementById('editTurnoId').value = id;
    document.getElementById('editTurnoNombre').value = nombre;
    document.getElementById('editTurnoApellido').value = apellido;
    document.getElementById('editTurnoCelular').value = turno.cliente_celular || turno.celular || '';
    document.getElementById('editTurnoFecha').value = turno.fecha;
    document.getElementById('editTurnoHora').value = turno.hora.substring(0, 5);
    document.getElementById('editTurnoNotas').value = turno.notas || '';
    if (document.getElementById('editTurnoAsistio')) {
        const estAsistio = window.isTurnoAsistido(turno) ? '1' : '0';
        document.getElementById('editTurnoAsistio').value = estAsistio;
    }

    // Configurar UI según sea pasado o futuro
    const alertEl = document.getElementById('pastTurnoAlert');
    if (alertEl) {
        if (isPast) alertEl.classList.remove('hidden');
        else alertEl.classList.add('hidden');
    }

    const pendingBanner = document.getElementById('pendingTurnoBanner');
    if (pendingBanner) {
        const isPendingFuture = (turno.estado === 'pendiente' && !isPast);
        if (isPendingFuture) {
            pendingBanner.classList.remove('hidden');
            const btnConf = document.getElementById('btnModalConfirmarPendiente');
            const btnCanc = document.getElementById('btnModalCancelarPendiente');
            if (btnConf) {
                btnConf.onclick = () => {
                    window.closeEditTurnoModal();
                    window.confirmarTurnoAdmin(id);
                };
            }
            if (btnCanc) {
                btnCanc.onclick = () => {
                    window.closeEditTurnoModal();
                    window.cancelarTurnoAdmin(id);
                };
            }
        } else {
            pendingBanner.classList.add('hidden');
        }
    }

    const modalTitleText = document.getElementById('editModalTitleText');
    const fullClientName = `${nombre} ${apellido}`.trim() || (isPast ? 'Detalles del Turno' : 'Gestionar Turno');
    if (modalTitleText) {
        modalTitleText.textContent = fullClientName;
    }

    const avatarEl = document.getElementById('editModalClientAvatar');
    if (avatarEl) {
        const initials = ((nombre[0] || '') + (apellido[0] || nombre[1] || '')).toUpperCase() || 'TU';
        avatarEl.textContent = initials;
    }

    const statusPill = document.getElementById('editModalStatusPill');
    if (statusPill) {
        if (turno.estado === 'pendiente') {
            statusPill.textContent = 'Pendiente';
            statusPill.className = 'text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800';
        } else if (isPast) {
            statusPill.textContent = 'Historial';
            statusPill.className = 'text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-700';
        } else {
            statusPill.textContent = 'Confirmado';
            statusPill.className = 'text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800';
        }
    }

    const subtitleEl = document.getElementById('editModalSubtitleText');
    if (subtitleEl) {
        try {
            const [yy, mm, dd] = String(turno.fecha || '').split('-').map(Number);
            const dateLabel = (!isNaN(yy) && !isNaN(mm) && !isNaN(dd))
                ? new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'short' }).format(new Date(yy, mm - 1, dd))
                : turno.fecha;
            const svcPart = turno.servicio ? ` · ${turno.servicio}` : '';
            subtitleEl.textContent = `${dateLabel} · ${String(turno.hora || '').substring(0, 5)} hs${svcPart}`;
        } catch (e) {
            subtitleEl.textContent = `${turno.fecha} · ${String(turno.hora || '').substring(0, 5)} hs`;
        }
    }

    // Conectar botones rápidos de la cabecera del modal
    const btnWa = document.getElementById('btnEditModalWhatsApp');
    const btnRec = document.getElementById('btnEditModalRecordar');
    const btnDel = document.getElementById('btnEditModalEliminar');
    const hasCel = Boolean((turno.cliente_celular || turno.celular || '').trim());
    if (btnWa) {
        btnWa.classList.toggle('hidden', !hasCel);
        btnWa.onclick = () => { if (typeof window.contactarWhatsApp === 'function') window.contactarWhatsApp(id); };
    }
    if (btnRec) {
        btnRec.classList.toggle('hidden', !hasCel || isPast || turno.estado === 'pendiente');
        btnRec.onclick = () => { if (typeof window.recordatorioWhatsApp === 'function') window.recordatorioWhatsApp(id); };
    }
    if (btnDel) {
        btnDel.onclick = () => {
            window.closeEditTurnoModal();
            if (typeof window.cancelarTurnoAdmin === 'function') window.cancelarTurnoAdmin(id);
        };
    }

    const submitBtn = document.getElementById('editTurnoForm')?.querySelector('button[type="submit"]');
    if (submitBtn) {
        submitBtn.innerHTML = `<span class="material-symbols-outlined text-[18px]">check</span><span>${isPast ? 'Guardar Asistencia / Notas' : 'Guardar Cambios'}</span>`;
    }

    const inputsToLock = [
        document.getElementById('editTurnoNombre'),
        document.getElementById('editTurnoApellido'),
        document.getElementById('editTurnoCelular'),
        document.getElementById('editTurnoFecha'),
        document.getElementById('editTurnoHora'),
        document.getElementById('editTurnoServicio'),
        document.getElementById('editTurnoProfesional')
    ];

    inputsToLock.forEach(input => {
        if (!input) return;
        if (isPast) {
            if (input.tagName === 'SELECT') {
                input.disabled = true;
            } else {
                input.readOnly = true;
            }
            input.classList.add('bg-slate-100', 'opacity-70', 'pointer-events-none');
        } else {
            if (input.tagName === 'SELECT') {
                input.disabled = false;
            } else {
                input.readOnly = false;
            }
            input.classList.remove('bg-slate-100', 'opacity-70', 'pointer-events-none');
        }
    });

    // 5. Mostrar modal
    const content = document.getElementById('editTurnoModalContent');
    modal.classList.remove('hidden');
    if (typeof window.setModalScrollLock === 'function') window.setModalScrollLock(true);
    setTimeout(() => {
        modal.classList.remove('opacity-0');
        content.classList.remove('scale-95');
    }, 10);
};

window.closeEditTurnoModal = function () {
    const modal = document.getElementById('editTurnoModal');
    const content = document.getElementById('editTurnoModalContent');
    if (typeof window.setModalScrollLock === 'function') window.setModalScrollLock(false);
    if (modal && content) {
        modal.classList.add('opacity-0');
        content.classList.add('scale-95');
        setTimeout(() => {
            modal.classList.add('hidden');
        }, 300);
    }
};

// --- Modal Global de Papelera de Reciclaje ---
window.openPapeleraModal = function () {
    let modal = document.getElementById('papeleraModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'papeleraModal';
        modal.className = 'fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[200] flex items-center justify-center p-4 pt-16 sm:pt-20 opacity-0 transition-opacity duration-300 overflow-y-auto hidden';
        modal.innerHTML = `
            <div class="bg-white dark:bg-slate-800 rounded-[2.5rem] shadow-2xl max-w-2xl w-full p-6 sm:p-8 transform scale-95 transition-transform duration-300 max-h-[85vh] flex flex-col my-auto border border-slate-100 dark:border-slate-700" id="papeleraModalContent">
                <div class="flex justify-between items-center mb-4 shrink-0">
                    <h2 class="text-xl sm:text-2xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                        <span class="material-symbols-outlined text-red-500 text-2xl">delete_sweep</span> Papelera de Reciclaje
                    </h2>
                    <button type="button" onclick="window.closePapeleraModal()" class="text-slate-400 hover:text-red-500 transition-colors">
                        <span class="material-symbols-outlined">close</span>
                    </button>
                </div>
                <div class="p-3 mb-4 text-slate-600 dark:text-slate-300 rounded-xl border border-slate-200 dark:border-slate-700 flex items-start gap-2.5 text-xs bg-slate-50 dark:bg-slate-900/60 shrink-0">
                    <span class="material-symbols-outlined text-slate-400 text-[18px] shrink-0 mt-0.5">info</span>
                    <div>
                        <p class="font-bold text-slate-700 dark:text-slate-200">Turnos Cancelados y Borrados</p>
                        <p class="text-slate-500 dark:text-slate-400">Puedes restaurar cualquier turno si se eliminó por error o borrarlo definitivamente.</p>
                    </div>
                </div>
                <div id="papeleraList" class="space-y-3 overflow-y-auto pr-1 flex-1 custom-scrollbar min-h-[150px]">
                    <p class="text-center text-slate-400 py-8 text-sm">Cargando papelera...</p>
                </div>
                <div class="mt-4 pt-4 border-t border-slate-200 dark:border-slate-700 flex justify-between items-center shrink-0">
                    <button onclick="window.vaciarPapeleraCompletamente()" class="text-xs font-bold text-red-600 hover:text-red-700 dark:text-red-400 flex items-center gap-1">
                        <span class="material-symbols-outlined text-[16px]">delete_forever</span> Vaciar Papelera
                    </button>
                    <button onclick="window.closePapeleraModal()" class="px-4 py-2 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 font-bold rounded-xl text-xs transition-colors">
                        Cerrar
                    </button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
    }

    modal.classList.remove('hidden');
    if (typeof window.setModalScrollLock === 'function') window.setModalScrollLock(true);
    setTimeout(() => {
        modal.classList.remove('opacity-0');
        const content = document.getElementById('papeleraModalContent');
        if (content) content.classList.remove('scale-95');
    }, 10);

    const container = document.getElementById('papeleraList');
    if (container) container.innerHTML = '<p class="text-center text-slate-400 py-8 text-sm">Cargando papelera...</p>';

    fetch('backend/gestionar_papelera.php')
        .then(res => res.json())
        .then(data => {
            if (data.success && Array.isArray(data.data)) {
                window.renderPapeleraModalList(data.data);
            } else {
                if (container) container.innerHTML = '<p class="text-center text-red-500 py-8 text-sm">Error al cargar la papelera.</p>';
            }
        })
        .catch(() => {
            if (container) container.innerHTML = '<p class="text-center text-red-500 py-8 text-sm">Error de conexión al cargar la papelera.</p>';
        });
};

window.closePapeleraModal = function () {
    const modal = document.getElementById('papeleraModal');
    const content = document.getElementById('papeleraModalContent');
    if (typeof window.setModalScrollLock === 'function') window.setModalScrollLock(false);
    if (modal) {
        modal.classList.add('opacity-0');
        if (content) content.classList.add('scale-95');
        setTimeout(() => modal.classList.add('hidden'), 300);
    }
};

window.renderPapeleraModalList = function (list) {
    const container = document.getElementById('papeleraList');
    if (!container) return;
    if (!Array.isArray(list) || list.length === 0) {
        container.innerHTML = '<div class="p-8 text-center text-sm font-medium text-slate-400 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">No hay turnos en la papelera.</div>';
        return;
    }

    let html = '';
    list.forEach(t => {
        const clienteName = t.cliente_nombre || (t.nombre + ' ' + (t.apellido || '')) || 'Cliente';
        const celular = t.cliente_celular || t.celular || '';
        const fElim = t.fecha_eliminado ? new Date(t.fecha_eliminado).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) : 'Reciente';

        html += `
            <div class="bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 rounded-xl p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 hover:border-slate-300 dark:hover:border-slate-600 transition-all">
                <div class="flex-1 min-w-0">
                    <div class="flex items-center gap-2 mb-1">
                        <span class="bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300 text-[10px] font-bold px-2 py-0.5 rounded uppercase border border-red-200 dark:border-red-800">${t.estado || 'eliminado'}</span>
                        <span class="text-[11px] text-slate-400 font-medium">Movido: ${fElim}</span>
                    </div>
                    <h4 class="font-bold text-slate-900 dark:text-slate-100 text-sm sm:text-base line-through opacity-80">${clienteName}</h4>
                    <p class="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-0.5 flex flex-wrap items-center gap-2">
                        <span>📅 ${t.fecha} • ${t.hora} hs</span>
                        <span>✂️ ${t.servicio}</span>
                        ${celular ? `<span>📱 ${celular}</span>` : ''}
                    </p>
                </div>
                <div class="flex items-center gap-2 w-full sm:w-auto">
                    <button onclick="window.restaurarTurnoAdmin(${t.id})" class="flex-1 sm:flex-none px-3 py-1.5 bg-green-50 hover:bg-green-100 dark:bg-green-950/40 dark:hover:bg-green-900/60 text-green-700 dark:text-green-300 font-bold rounded-lg text-xs border border-green-200 dark:border-green-800 transition-all flex items-center justify-center gap-1">
                        <span class="material-symbols-outlined text-[15px]">restore</span> Restaurar
                    </button>
                    <button onclick="window.eliminarTurnoPermanente(${t.id})" class="flex-1 sm:flex-none px-3 py-1.5 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:hover:bg-red-900/60 text-red-600 dark:text-red-300 font-bold rounded-lg text-xs border border-red-200 dark:border-red-800 transition-all flex items-center justify-center gap-1" title="Eliminar permanentemente">
                        <span class="material-symbols-outlined text-[15px]">delete_forever</span> Borrar
                    </button>
                </div>
            </div>
        `;
    });
    container.innerHTML = html;
};

window.toggleAsistenciaTurno = function (idTurno, nuevoEstado) {
    fetch('backend/marcar_asistencia.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_turno: idTurno, asistio: nuevoEstado })
    })
        .then(r => r.json())
        .then(res => {
            if (res.success) {
                if (typeof showToast === 'function') {
                    showToast(nuevoEstado === 1 ? '✓ Asistencia confirmada' : 'Asistencia registrada como no asistió', 'success');
                }
                if (typeof window.cargarAgenda === 'function') window.cargarAgenda();
                if (typeof window.refreshCalendarData === 'function') window.refreshCalendarData();
                if (typeof window.loadStatistics === 'function') window.loadStatistics();
            } else {
                if (typeof showToast === 'function') showToast(res.error || 'Error al actualizar asistencia', 'error');
            }
        })
        .catch(() => {
            if (typeof showToast === 'function') showToast('Error de conexión', 'error');
        });
};

// Función global para iniciar demostración interactiva (Botón Pruébalo ahora)
window.iniciarDemo = function () {
    const btn = document.activeElement;
    const originalText = btn && btn.tagName === 'BUTTON' ? btn.textContent : '';
    if (btn && btn.tagName === 'BUTTON') {
        btn.disabled = true;
        btn.textContent = 'Iniciando Demo...';
    }

    // Redirige al script que inicializa y resetea la DB temporal automáticamente
    window.location.href = 'demo.php';
};


// ==========================================
// LÓGICA CONFIGURACIÓN WEB (ADMIN)
// ==========================================

function loadAdminWebConfig() {
    const slug = (typeof negocioSlug !== 'undefined' && negocioSlug) ? negocioSlug : ((window.currentWebData && window.currentWebData.ruta) ? window.currentWebData.ruta : '');
    const customUrl = slug ? ('backend/guardar_web.php?n=' + encodeURIComponent(slug)) : 'backend/guardar_web.php';
    fetch(customUrl)
        .then(res => res.json())
        .then(data => {
            if (data && !data.error) {
                if (document.getElementById('colorPrimarioInput')) document.getElementById('colorPrimarioInput').value = data.color_primario_web || data.color_primario || '#D11149';
                if (document.getElementById('colorFondoInput')) document.getElementById('colorFondoInput').value = data.color_fondo || '#ffffff';
                if (document.getElementById('tituloWebInput')) document.getElementById('tituloWebInput').value = data.titulo || '';
            }
        })
        .catch(err => console.error('Error al cargar config web:', err));
}

function handleWebConfigSubmit(e) {
    e.preventDefault();
    const submitBtn = e.target.querySelector('button[type="submit"]');
    const originalText = submitBtn ? submitBtn.innerHTML : 'Guardar Diseño';
    if (submitBtn) submitBtn.innerHTML = 'Guardando...';

    const payload = {
        color_primario_web: document.getElementById('colorPrimarioInput')?.value || '#D11149',
        color_fondo: document.getElementById('colorFondoInput')?.value || '#ffffff',
        titulo: document.getElementById('tituloWebInput')?.value || ''
    };

    fetch('backend/guardar_web.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                showToast('Configuración visual guardada', 'success');
                applyWebCustomization(); // Refrescar los colores en pantalla sin recargar
            } else {
                showToast(data.error || 'Error al guardar la configuración.', 'error');
            }
        })
        .catch(err => console.error('Error:', err))
        .finally(() => { if (submitBtn) submitBtn.innerHTML = originalText; });
}

// ==========================================
window.clearUserCustomColors = function () {
    localStorage.removeItem('user_color_primario');
    localStorage.removeItem('user_color_secundario');
    localStorage.removeItem('user_colores_extra_json');
    const style = document.getElementById('agendatina-user-custom-colors');
    if (style) style.remove();
};

function logout(redirect = 'login.html') {
    showConfirm('Cerrar sesión', '¿Estás seguro que deseas salir de tu cuenta?', 'Cerrar sesión', 'bg-red-600 hover:bg-red-700', () => {
        if (typeof window.clearUserCustomColors === 'function') window.clearUserCustomColors();
        sessionStorage.clear();
        localStorage.clear();
        return fetch('backend/logout.php').then(() => window.location.href = redirect);
    });
}
window.logout = logout;
window.logoutAdminSession = logout;
window.logoutDashboard = logout;

// ==========================================
// LÓGICA PARA DASHBOARD.HTML
// ==========================================

window.currentWebData = window.currentWebData || {};

function loadDashboardData() {
    const fetchPerfilWithRetry = async () => {
        const doFetch = () => fetch('backend/perfil.php')
            .then(async res => {
                const text = await res.text();
                try {
                    return JSON.parse(text);
                } catch (e) {
                    console.error('Error PHP en perfil.php (Dashboard):', text);
                    return { success: false, error: 'Respuesta inválida de perfil.php' };
                }
            }).catch(err => ({ success: false, error: err.message }));

        let resPerfil = await doFetch();
        if (!resPerfil || !resPerfil.success) {
            await new Promise(r => setTimeout(r, 250));
            resPerfil = await doFetch();
        }
        return resPerfil;
    };

    return Promise.all([
        fetchPerfilWithRetry(),
        fetch('backend/guardar_web.php')
            .then(async res => {
                const text = await res.text();
                try {
                    return JSON.parse(text);
                } catch (e) {
                    return {};
                }
            }).catch(() => ({})),
        fetch('backend/obtener_precios.php').then(res => res.json()).catch(() => null),
        fetch('backend/gestionar_servicios.php').then(res => res.json()).catch(() => []),
        fetch('backend/obtener_agenda.php').then(res => res.json()).catch(() => [])
    ])
        .then(([data, webData, pData, services, turnos]) => {
            if (!data || !data.success) {
                if (window.location.protocol === 'file:') {
                    console.warn('Protocolo file: detectado. Mostrando preview visual del dashboard...');
                    const loader = document.getElementById('dashboardLoader');
                    if (loader) loader.classList.add('hidden');
                    const content = document.getElementById('dashboardMainContent');
                    if (content) {
                        content.classList.remove('hidden', 'opacity-0');
                        content.classList.add('opacity-100');
                    }
                    return;
                }
                const errReason = (data && data.error) ? data.error : 'Sin respuesta del servidor o desconexión de red';
                console.error('⚠️ [Error al cargar información del panel] No se pudo recuperar la sesión o datos del negocio. Motivo:', errReason);
                const loader = document.getElementById('dashboardLoader');
                if (loader) {
                    loader.innerHTML = `
                    <div class="text-center py-12 px-4 max-w-md mx-auto">
                        <span class="material-symbols-outlined text-4xl text-amber-500 mb-3 animate-spin">refresh</span>
                        <h3 class="text-lg font-bold text-slate-800 mb-2">Redirigiendo a inicio de sesión...</h3>
                        <p class="text-xs text-slate-500 mb-5">${errReason}</p>
                    </div>
                `;
                }
                setTimeout(() => {
                    window.location.href = 'login.html';
                }, 600);
                return;
            }
            window.hasRetriedDashboardAuth = false;
            sessionStorage.removeItem('demo_retry_attempted');

            sessionStorage.setItem('agendatina_session', 'active');
            const business = data.business || {};
            if (webData && !webData.error && webData.fecha_alta) {
                business.fecha_alta = webData.fecha_alta;
                if (webData.plan) business.plan = webData.plan;
                if (webData.estado_pago) business.estado_pago = webData.estado_pago;
                if (webData.ultimo_pago) business.ultimo_pago = webData.ultimo_pago;
            }
            window.currentUserData = data.user || {};
            window.currentBusinessData = business;

            // Aplicar permisos inmediatamente si la función está disponible
            if (typeof window.applyDashboardPermissions === 'function') {
                window.applyDashboardPermissions(window.currentUserData);
            }

            // Mantener sincronizado window.currentWebData (incluyendo tipo_calendario) para navegación de notificaciones
            window.currentWebData = Object.assign(window.currentWebData || {}, webData || {});

            // Sincronizar colores personalizados del perfil y la web inmediatamente en el Dashboard
            const pCol = webData.color_primario || data.color_primario || business.color_primario || (data.user && data.user.color_primario);
            const sCol = webData.color_secundario || data.color_secundario || business.color_secundario || (data.user && data.user.color_secundario);
            const exCol = webData.colores_extra_json || data.colores_extra_json || business.colores_extra_json;
            if (typeof window.applyUserCustomColors === 'function') {
                window.applyUserCustomColors(pCol, sCol, exCol);
            }
            const degradeFlag = (webData && webData.usar_fondo_degrade !== undefined)
                ? webData.usar_fondo_degrade
                : (data.usar_fondo_degrade !== undefined ? data.usar_fondo_degrade : business.usar_fondo_degrade);
            if (degradeFlag == 1 || degradeFlag === '1' || degradeFlag === true) {
                document.body.setAttribute('data-degrade', '1');
                document.body.classList.add('calendar-degrade-active');
            } else if (degradeFlag !== undefined) {
                document.body.removeAttribute('data-degrade');
                document.body.classList.remove('calendar-degrade-active');
            }

            // Modificar el saludo y el subtítulo
            const dashGreeting = document.getElementById('dashGreeting');
            const dashSubGreeting = document.getElementById('dashSubGreeting');
            if (dashGreeting && window.currentUserData.nombre_completo) {
                const fullName = window.currentUserData.nombre_completo.trim();
                dashGreeting.innerHTML = `¡Hola, <span style="color: var(--color-secundario, #fc8712);" class="font-black">${fullName}</span>!`;
            }
            if (dashSubGreeting && business.nombre_fantasia) {
                dashSubGreeting.innerHTML = `Gestionemos juntos tu negocio <span style="color: var(--color-secundario, #fc8712); background-color: color-mix(in srgb, var(--color-secundario, #fc8712) 10%, transparent); border-color: color-mix(in srgb, var(--color-secundario, #fc8712) 20%, transparent);" class="font-extrabold px-2 py-0.5 rounded-lg border inline-block">${business.nombre_fantasia}</span>`;
            }

            window.currentCustomNotifs = data.notificaciones || [];

            // Animaciones de Bienvenida (Primer inicio) y Modo Demo
            if (sessionStorage.getItem('agendatina_demo_alert')) {
                sessionStorage.removeItem('agendatina_demo_alert');
                setTimeout(() => {
                    if (typeof window.openDemoWelcomeNoticeModal === 'function') {
                        window.openDemoWelcomeNoticeModal();
                    }
                }, 300);
            }

            // Si el profesional debe cambiar su contraseña obligatoriamente por seguridad
            if (data.user && data.user.must_change_password) {
                setTimeout(() => {
                    if (typeof window.openObligatoryPasswordModal === 'function') {
                        window.openObligatoryPasswordModal();
                    }
                }, 1200);
            }

            // Modo DEMO: Ocultar botones de reporte y soporte / Mostrar para usuarios reales
            const isDemoUserCheck = (window.currentUserData && window.currentUserData.email === 'demo@agendatina.site') || (business && (business.ruta === 'demo' || business.is_demo));
            const cardSupport = document.getElementById('cardSupport');
            if (cardSupport) {
                cardSupport.style.display = isDemoUserCheck ? 'none' : 'flex';
            }
            if (isDemoUserCheck) {
                document.querySelectorAll('button[onclick^="openReportErrorModal"]').forEach(btn => btn.style.display = 'none');
            }

            // Actualizar Nombre y Avatar en el Navbar como fallback rápido si tarda en cargar la web
            const dashBusinessName = document.getElementById('dashboardBusinessName');
            const bName = business.nombre_fantasia || 'Mi Negocio';
            if (dashBusinessName) {
                const currentText = dashBusinessName.textContent.trim();
                if (currentText === 'Cargando...' || currentText === 'Mi Negocio') {
                    const existingBtn = document.getElementById('navSwitchBizBtn');
                    dashBusinessName.textContent = bName;
                    if (existingBtn) {
                        dashBusinessName.insertBefore(existingBtn, dashBusinessName.firstChild);
                    }
                }
            }
            const navAvatarQuick = document.getElementById('navAvatar');
            if (navAvatarQuick && !navAvatarQuick.querySelector('img')) {
                const initials = (typeof window.getCleanInitials === 'function')
                    ? window.getCleanInitials(bName)
                    : bName.replace(/[^a-zA-Z0-9]/g, '').substring(0, 2).toUpperCase();
                navAvatarQuick.textContent = initials || 'AG';
            }

            // Actualizar Plan en el Navbar
            const isDemoAccount = (window.currentUserData && window.currentUserData.email && window.currentUserData.email.includes('demo')) || (business && (business.ruta === 'demo' || business.is_demo));
            const navPlanName = document.getElementById('navPlanName');
            let displayPlan = isDemoAccount ? (business.plan ? `Plan ${business.plan}` : 'Plan Completo') : (business.plan || 'Plan Simple');
            if (displayPlan.toLowerCase().includes('básico') || displayPlan.toLowerCase().includes('basico')) {
                displayPlan = 'Plan Simple';
            } else if (!displayPlan.toLowerCase().includes('plan')) {
                displayPlan = 'Plan ' + displayPlan.charAt(0).toUpperCase() + displayPlan.slice(1);
            }
            if (navPlanName) navPlanName.textContent = displayPlan;

            // Alerta si los días de trabajo están vacíos
            const configAlertBanner = document.getElementById('configAlertBanner');
            if (configAlertBanner) {
                configAlertBanner.classList.add('hidden');
                configAlertBanner.classList.remove('flex');
            }

            // Configurar modal de pago con el plan correcto
            const paymentPlanName = document.getElementById('paymentPlanName');
            if (paymentPlanName) paymentPlanName.textContent = displayPlan;

            const paymentPrice = document.getElementById('paymentPrice');

            const planStr = (business.plan || '').toLowerCase();
            const dbStatus = business.estado_pago || 'prueba';

            // Ocultar funciones del dashboard según el plan contratado
            const cardAgenda = document.getElementById('cardAgenda');
            const cardWeb = document.getElementById('cardWeb');
            const cardCalendario = document.getElementById('cardCalendario');
            const cardClientes = document.getElementById('cardClientes');

            const dashHeroBtnAgenda = document.getElementById('dashHeroBtnAgenda');
            const dashHeroBtnCalendario = document.getElementById('dashHeroBtnCalendario');

            // Actualizar el enlace al calendario detectando si es mensual o semanal
            const isWeekly = webData.tipo_calendario === 'semanal';
            const calHref = isWeekly ? 'calendarioSemanal.html' : 'calendarioMensual.html';
            if (cardCalendario) {
                cardCalendario.href = calHref;
            }
            if (dashHeroBtnCalendario) {
                dashHeroBtnCalendario.href = calHref;
            }

            const isProfUser = (window.currentUserData.rol === 'profesional' || window.currentUserData.rol_en_local === 'profesional');

            if (!isProfUser && cardAgenda && cardWeb) {
                cardAgenda.style.display = 'flex';
                cardWeb.style.display = 'flex';
                if (cardClientes) cardClientes.style.display = 'flex';

                const isDemoAcc = business.ruta === 'demo' || business.subdominio === 'demo' || business.is_demo === true;
                const isPremAcc = isDemoAcc || planStr.includes('premium') || planStr.includes('completo');

                if (planStr.includes('básico') || planStr.includes('basico') || planStr.includes('simple')) {
                    cardAgenda.style.display = 'none'; // Plan simple: Oculta Agenda, Web y Clientes
                    cardWeb.style.display = 'none';
                    if (cardClientes) cardClientes.style.display = 'none';
                    if (dashHeroBtnAgenda) dashHeroBtnAgenda.style.display = 'none';
                    if (dashHeroBtnCalendario) {
                        dashHeroBtnCalendario.className = 'flex items-center gap-2 px-4 py-2 bg-primary text-white font-bold text-xs rounded-lg hover:bg-primary/90 transition-colors shadow-sm';
                        const calSpan = dashHeroBtnCalendario.querySelector('span:last-child');
                        if (calSpan) {
                            calSpan.className = '';
                            calSpan.textContent = 'Ver Calendario';
                        }
                    }
                } else if (planStr.includes('intermedio') || planStr.includes('profesional')) {
                    // Plan Profesional: Incluye Agenda y Página Web (mi-web). Solo Clientes/Alumnos es exclusivo de Premium
                    cardAgenda.style.display = 'flex';
                    cardWeb.style.display = 'flex';
                    if (cardClientes) cardClientes.style.display = 'none';
                    if (dashHeroBtnAgenda) dashHeroBtnAgenda.style.display = 'flex';
                } else {
                    // Plan Premium / Demo
                    cardAgenda.style.display = 'flex';
                    cardWeb.style.display = 'flex';
                    if (cardClientes) cardClientes.style.display = 'flex';
                    if (dashHeroBtnAgenda) dashHeroBtnAgenda.style.display = 'flex';
                }

                if (cardClientes && !isPremAcc) {
                    cardClientes.style.display = 'none';
                }

                // Respaldo de seguridad por si el plan falló en cargar antes
                if (data.plan) {
                    const navPlanName = document.getElementById('navPlanName');
                    if (navPlanName && (navPlanName.textContent === 'Cargando plan...' || navPlanName.textContent === 'Plan Básico' || navPlanName.textContent === 'Plan Simple')) {
                        let pName = data.plan;
                        if (pName.toLowerCase().includes('básico') || pName.toLowerCase().includes('basico')) pName = 'Simple';
                        if (!pName.toLowerCase().includes('plan')) pName = 'Plan ' + pName.charAt(0).toUpperCase() + pName.slice(1);
                        navPlanName.textContent = pName;
                    }
                }
            }

            // Calcular estado de suscripción
            const fechaAltaStr = business.fecha_alta ? business.fecha_alta.split(' ')[0] : new Date().toISOString().split('T')[0];

            const subscriptionData = {
                status: dbStatus,
                fechaAlta: fechaAltaStr,
                lastPaymentDate: business.ultimo_pago ? business.ultimo_pago.split(' ')[0] : null,
                plan: (business.plan && !business.plan.toLowerCase().includes('basic')) ? business.plan : 'Simple'
            };

            // Integrar la carga de precios al Banner de Suscripción y al Modal de Pago
            const profCount = Math.max(1, parseInt(business.max_profesionales || 1));

            if (pData && pData.success) {
                window.globalPricesData = pData.data;
            }

            let finalPrice = window.getEffectivePrice(planStr, profCount);
            let formattedPrice = finalPrice.toLocaleString('es-AR', { maximumFractionDigits: 0 });

            if (paymentPrice) {
                let discountBadge = '';
                if (profCount > 1) {
                    const volDisc = Math.min(50, profCount * 5);
                    discountBadge = `<div class="flex flex-wrap items-center justify-center gap-2 mb-1"><span class="bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-md text-xs font-bold">-${volDisc}% OFF EQUIPO (${profCount} prof.)</span></div>`;
                } else if (pData && pData.success && parseInt(pData.data.descuento_porcentaje) > 0) {
                    const discount = parseInt(pData.data.descuento_porcentaje);
                    const basePrice = (planStr.includes('intermedio') || planStr.includes('profesional')) ? parseFloat(pData.data.precio_intermedio) : ((planStr.includes('completo') || planStr.includes('premium')) ? parseFloat(pData.data.precio_premium) : parseFloat(pData.data.precio_basico));
                    discountBadge = `<div class="flex flex-wrap items-center justify-center gap-2 mb-1"><span class="text-sm text-slate-400 line-through font-medium">$${basePrice.toLocaleString('es-AR', { maximumFractionDigits: 0 })}</span><span class="bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-md text-xs font-bold">-${discount}% OFF</span></div>`;
                }
                paymentPrice.innerHTML = `${discountBadge}$${formattedPrice} <span class="text-base font-normal text-slate-400">/mes</span>`;
            }

            subscriptionData.priceFormatted = formattedPrice;
            checkSubscription(subscriptionData);

            // --- CUESTIONARIO DE CONFIGURACIÓN INICIAL (reemplaza Primeros Pasos; se oculta al completarse) ---
            const onboardingWidget = document.getElementById('onboardingWidget');
            if (onboardingWidget) {
                const isDemoUser = (window.currentUserData && window.currentUserData.email && window.currentUserData.email.includes('demo')) ||
                    (business && (business.ruta === 'demo' || business.subdominio === 'demo' || business.is_demo === true)) ||
                    sessionStorage.getItem('is_demo_user') === 'true';

                const hasConfig = Boolean(webData && webData.dias_trabajo && String(webData.dias_trabajo).trim() !== '');
                const hasServices = Array.isArray(services) && services.length > 0;
                const cuestionarioCompletado = parseInt(business?.cuestionario_completado || 0, 10) === 1;
                const isAlreadyConfiguredLegacy = (hasConfig && hasServices);

                if (isProfUser || (!isDemoUser && (cuestionarioCompletado || isAlreadyConfiguredLegacy))) {
                    onboardingWidget.classList.add('hidden');
                    onboardingWidget.style.display = 'none';
                } else {
                    onboardingWidget.classList.remove('hidden');
                    onboardingWidget.style.display = 'block';
                    if (typeof window.initSetupQuestionnaire === 'function') {
                        window.initSetupQuestionnaire({
                            business: business || {},
                            webData: webData || {},
                            services: Array.isArray(services) ? services : [],
                            planStr: String(planStr || ''),
                            profCount: profCount,
                            isDemoUser: isDemoUser
                        });
                    }
                }
            }

            // Inicializar buscador inteligente de módulos en el Dashboard
            if (typeof window.initDashboardModuleSearch === 'function') {
                window.initDashboardModuleSearch(webData || {}, business || {});
            }

            // --- QUICK STATS EN EL HERO ---
            try {
                const today = new Date();
                const todayStr = today.toISOString().split('T')[0];
                const mesActual = today.getMonth();
                const anioActual = today.getFullYear();

                const allTurnos = Array.isArray(turnos) ? turnos : [];
                const totalCount = allTurnos.length;
                const pendCount = allTurnos.filter(t => t.estado === 'pendiente').length;
                const todayCount = allTurnos.filter(t => t.fecha && t.fecha.startsWith(todayStr)).length;
                const mesCount = allTurnos.filter(t => {
                    if (!t.fecha) return false;
                    const d = new Date(t.fecha);
                    return d.getMonth() === mesActual && d.getFullYear() === anioActual && (t.estado === 'confirmado' || t.estado === 'completado');
                }).length;

                const elHoy = document.getElementById('statHoy');
                const elPend = document.getElementById('statPendHero');
                const elMes = document.getElementById('statMes');
                const elTot = document.getElementById('statTotalHero');
                if (elHoy) elHoy.textContent = todayCount;
                if (elPend) elPend.textContent = pendCount;
                if (elMes) elMes.textContent = mesCount;
                if (elTot) elTot.textContent = totalCount;

                // También actualizar los stats del modal de perfil (IDs statTotal, statConf, statPend)
                const elStatTotal = document.getElementById('statTotal');
                const elStatConf = document.getElementById('statConf');
                const elStatPend2 = document.getElementById('statPend');
                if (elStatTotal) elStatTotal.textContent = totalCount;
                if (elStatConf) elStatConf.textContent = allTurnos.filter(t => t.estado === 'confirmado' || t.estado === 'completado').length;
                if (elStatPend2) elStatPend2.textContent = pendCount;
            } catch (e) { /* silencioso */ }

            checkNotifications(); // Cargar notificaciones en la campanita
            loadDashboardChart(webData.color_primario || '#d11149');

            // Aplicar permisos del rol antes de revelar el contenido del panel
            if (typeof window.applyDashboardPermissions === 'function') {
                window.applyDashboardPermissions(window.currentUserData);
            }

            // Mantener sincronizado window.currentWebData (incluyendo tipo_calendario) para navegación de notificaciones
            window.currentWebData = Object.assign(window.currentWebData || {}, webData || {});

            // Revelar el dashboard suavemente
            const loader = document.getElementById('dashboardLoader');
            const mainContent = document.getElementById('dashboardMainContent');
            if (loader && mainContent) {
                loader.classList.add('hidden');
                mainContent.classList.remove('hidden');
                setTimeout(() => mainContent.classList.remove('opacity-0'), 50);
            }
        })
        .catch(err => {
            console.error('Error al cargar datos del dashboard:', err);
            const errMsg = window.getFetchErrorMessage(err, 'No se pudo cargar la información del panel.');
            showDashboardError(errMsg);
        });
}


function showDashboardError(msg) {
    const isOffline = (typeof navigator !== 'undefined' && navigator.onLine === false) || String(msg).toLowerCase().includes('conexión') || String(msg).toLowerCase().includes('internet');
    const title = isOffline ? 'Sin Conexión a Internet' : 'Error de Carga';
    const icon = isOffline ? 'wifi_off' : 'error';
    const text = isOffline ? 'No tienes conexión a internet. Por favor verifica tu red Wi-Fi o datos móviles e intenta nuevamente.' : msg;

    const loader = document.getElementById('dashboardLoader');
    if (loader) {
        loader.innerHTML = `
            <div class="p-6 max-w-sm mx-auto bg-white rounded-2xl shadow-md border border-red-100 text-center">
                <span class="material-symbols-outlined text-red-500 text-5xl mb-3">${icon}</span>
                <p class="font-bold text-slate-800 text-base mb-2">${title}</p>
                <p class="text-sm text-slate-500 mb-4">${text}</p>
                <button onclick="window.location.reload()" class="bg-primary text-white font-bold py-2 px-6 rounded-xl text-sm transition-all hover:bg-primary/90">Reintentar</button>
            </div>
        `;
    }
}

function checkSubscription(subscriptionData) {
    const banner = document.getElementById('subscriptionBanner');
    const subMessage = document.getElementById('subMessage');
    const subIcon = document.getElementById('subIcon');
    const subActionBtn = document.getElementById('subActionBtn');

    if (!banner) return;

    const todayZero = new Date();
    todayZero.setHours(0, 0, 0, 0);

    const fechaAlta = new Date(subscriptionData.fechaAlta.replace(/-/g, '/') + ' 00:00:00');
    const lastPayment = subscriptionData.lastPaymentDate ? new Date(subscriptionData.lastPaymentDate.replace(/-/g, '/') + ' 00:00:00') : null;

    let cycleStart = lastPayment ? lastPayment : fechaAlta;
    let cycleDays = 30; // Estándar de 30 días para todos los períodos de facturación
    let graceDays = (subscriptionData.status === 'prueba') ? 0 : 5;

    const cycleEnd = new Date(cycleStart);
    cycleEnd.setDate(cycleEnd.getDate() + cycleDays);

    const nextBillingStr = cycleEnd.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });

    const paymentDeadline = new Date(cycleEnd);
    paymentDeadline.setDate(paymentDeadline.getDate() + graceDays);

    const diffToCycleEnd = Math.ceil((cycleEnd - todayZero) / (1000 * 60 * 60 * 24));
    const diffToDeadline = Math.ceil((paymentDeadline - todayZero) / (1000 * 60 * 60 * 24));

    // Regla de visibilidad: El aviso de rutina solo se muestra los lunes o cuando falten 3 días o menos para el fin del ciclo
    const isMonday = todayZero.getDay() === 1;
    const showRoutineNotice = isMonday || diffToCycleEnd <= 3;

    // Variables de configuración de la UI
    let isDashboardBannerHidden = true;
    let dashBannerClass = '';
    let dashIcon = '';
    let dashMsg = '';
    let dashBtnText = '';
    let dashBtnClass = '';
    let showActionBtn = false;

    const isProf = (window.currentUserRole === 'profesional') ||
        (window.currentUserData && (window.currentUserData.rol === 'profesional' || window.currentUserData.rol_en_local === 'profesional'));

    let priceStr = (!isProf && subscriptionData.priceFormatted) ? ` <strong>$${subscriptionData.priceFormatted}</strong>` : '';

    if (subscriptionData.status === 'prueba') {
        if (diffToCycleEnd > 0) {
            isDashboardBannerHidden = !showRoutineNotice;
            dashBannerClass = 'mb-8 p-4 rounded-2xl shadow-sm flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between bg-blue-50 border border-blue-200 text-blue-800';
            dashIcon = 'schedule';
            dashMsg = isProf ?
                `Estás en tu período de prueba. Te quedan <strong>${diffToCycleEnd} días</strong> de acceso gratuito.` :
                `Estás en tu período de prueba. Te quedan <strong>${diffToCycleEnd} días</strong> de acceso gratuito. Tu próximo período de facturación inicia el <strong>${nextBillingStr}</strong> (Abonarás tu primer mes${priceStr}). <em>Nota: Los aumentos de tarifa se aplican a partir de tu siguiente ciclo de facturación.</em>`;
            showActionBtn = false; // El botón de pago no estará habilitado durante la prueba gratuita
        } else {
            subscriptionData.status = 'suspendido';
            isDashboardBannerHidden = false;
            dashBannerClass = 'mb-8 p-4 rounded-2xl shadow-sm flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between bg-red-50 border border-red-200 text-red-800';
            dashIcon = 'error';
            dashMsg = isProf ?
                'La cuenta del negocio se encuentra suspendida por falta de pago. Por favor, comunícate con el administrador o dueño del negocio para que realice el pago o abonado de la cuenta.' :
                `Tu período de prueba ha finalizado. Debes abonar tu primer mes${priceStr} para reactivar el servicio. El nuevo ciclo de 30 días correrá a partir de que el pago sea aprobado.`;
            dashBtnText = 'Pagar Plan';
            dashBtnClass = 'bg-red-600 hover:bg-red-700 text-white';
            showActionBtn = !isProf;
        }
    } else if (subscriptionData.status === 'beta') {
        if (diffToCycleEnd > 0) {
            isDashboardBannerHidden = !showRoutineNotice;
            dashBannerClass = 'mb-8 p-4 rounded-2xl shadow-sm flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between bg-blue-50 border border-blue-200 text-blue-800';
            dashIcon = 'schedule';
            dashMsg = `Estás en la fase beta. Te quedan ${diffToCycleEnd} días gratuitos.`;
            showActionBtn = false;
        } else if (diffToDeadline >= 0) {
            isDashboardBannerHidden = false;
            dashBannerClass = 'mb-8 p-4 rounded-2xl shadow-sm flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between bg-amber-50 border border-amber-200 text-amber-800';
            dashIcon = 'warning';
            dashMsg = isProf ?
                `Tu periodo beta ha finalizado. La cuenta registra días de gracia antes de ser suspendida.` :
                `Tu periodo beta ha finalizado. Tienes <strong>${diffToDeadline} días de gracia</strong> para abonar tu primer mes${priceStr} antes de que se suspenda el servicio.`;
            dashBtnText = 'Pagar ahora';
            dashBtnClass = 'bg-amber-500 hover:bg-amber-600 text-white';
            showActionBtn = !isProf;
        } else {
            subscriptionData.status = 'suspendido';
        }
    } else if (subscriptionData.status === 'activo' || subscriptionData.status === 'pagado') {
        if (diffToCycleEnd > 0) {
            isDashboardBannerHidden = !showRoutineNotice;
            dashBannerClass = 'mb-8 p-4 rounded-2xl shadow-sm flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between bg-emerald-50 border border-emerald-200 text-emerald-800';
            dashIcon = 'check_circle';
            dashMsg = `Tu cuenta está al día y tu pago fue aprobado. Te quedan <strong>${diffToCycleEnd} días</strong> de servicio.`;
            showActionBtn = false;
        } else if (diffToDeadline >= 0) {
            isDashboardBannerHidden = false;
            dashBannerClass = 'mb-8 p-4 rounded-2xl shadow-sm flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between bg-amber-50 border border-amber-200 text-amber-800';
            dashIcon = 'warning';
            dashMsg = isProf ?
                `El mes de servicio del negocio ha finalizado.` :
                `Tu mes de servicio ha finalizado. Tienes <strong>${diffToDeadline} días de gracia</strong> para renovar tu suscripción${priceStr} y evitar interrupciones.`;
            dashBtnText = 'Renovar Plan';
            dashBtnClass = 'bg-amber-500 hover:bg-amber-600 text-white';
            showActionBtn = !isProf;
        } else {
            subscriptionData.status = 'suspendido';
        }
    } else if (subscriptionData.status === 'pendiente_revision') {
        isDashboardBannerHidden = false;
        dashBannerClass = 'mb-8 p-4 rounded-2xl shadow-sm flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between bg-amber-50 border border-amber-200 text-amber-800';
        dashIcon = 'hourglass_empty';
        dashMsg = 'El pago del negocio está en revisión. Pronto actualizaremos el estado del servicio.';
        dashBtnText = 'Ver comprobantes';
        dashBtnClass = 'bg-amber-500 hover:bg-amber-600 text-white';
        showActionBtn = !isProf;
    }

    // Estado Impago / Suspendido
    if (subscriptionData.status === 'suspendido' || subscriptionData.status === 'unpaid') {
        isDashboardBannerHidden = false;
        dashBannerClass = 'mb-8 p-4 rounded-2xl shadow-sm flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between bg-red-50 border border-red-200 text-red-800';
        dashIcon = 'error';
        dashMsg = isProf ?
            'La cuenta del negocio se encuentra suspendida por falta de pago. Por favor, comunícate con el administrador o dueño del negocio para que realice el pago o abonado de la cuenta.' :
            `Tu último comprobante fue rechazado o tu cuenta registra un saldo pendiente. Aboná${priceStr} para reactivar el servicio.`;
        dashBtnText = 'Pagar Plan';
        dashBtnClass = 'bg-red-600 hover:bg-red-700 text-white';
        showActionBtn = !isProf;
    }

    const isDemo = (window.currentUserData && window.currentUserData.email && window.currentUserData.email.includes('demo')) ||
        (window.currentBusinessData && (window.currentBusinessData.ruta === 'demo' || window.currentBusinessData.is_demo)) ||
        (sessionStorage.getItem('is_demo_user') === 'true');

    if (isDemo) {
        isDashboardBannerHidden = true;
    }

    // Renderizado en Dashboard
    if (!isDashboardBannerHidden) {
        banner.className = dashBannerClass;
        subIcon.textContent = dashIcon;
        subMessage.innerHTML = dashMsg;
        banner.classList.remove('hidden');
    } else {
        banner.classList.add('hidden');
    }

    if (showActionBtn) {
        subActionBtn.textContent = dashBtnText;
        subActionBtn.className = `px-5 py-2.5 rounded-xl text-sm font-bold transition-transform hover:-translate-y-0.5 ${dashBtnClass}`;
        subActionBtn.classList.remove('hidden');
        if (subscriptionData.status === 'pendiente_revision' && window.currentBusinessData && window.currentBusinessData.comprobante) {
            subActionBtn.onclick = () => window.verComprobanteModal(window.currentBusinessData.comprobante);
        } else {
            subActionBtn.onclick = () => {
                if (isDemo) {
                    window.showDemoPaymentNoticeModal();
                } else {
                    window.location.href = 'pago.html';
                }
            };
        }
    } else {
        subActionBtn.classList.add('hidden');
    }
}

window.showDemoPaymentNoticeModal = function () {
    let modal = document.getElementById('globalDemoPaymentModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'globalDemoPaymentModal';
        modal.className = 'fixed inset-0 z-[999] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm transition-all duration-300';
        modal.innerHTML = `
            <div class="bg-white rounded-3xl p-8 max-w-md w-full shadow-2xl border border-slate-100 text-center animate-modal-pop">
                <div class="mx-auto flex items-center justify-center h-16 w-16 rounded-2xl bg-amber-50 text-amber-500 mb-4 border border-amber-100">
                    <span class="material-symbols-outlined text-3xl">info</span>
                </div>
                <h3 class="text-xl font-extrabold text-slate-800 mb-2">Cuenta de Demostración</h3>
                <p class="text-slate-600 text-sm leading-relaxed mb-6">
                    Estás explorando Agendatina en modo de <strong>Demostración</strong>. No es necesario abonar planes ni realizar pagos en esta cuenta de prueba.
                </p>
                <button onclick="document.getElementById('globalDemoPaymentModal').classList.add('hidden')" class="w-full bg-slate-800 hover:bg-slate-900 text-white font-extrabold py-3.5 px-6 rounded-2xl transition-all shadow-md cursor-pointer">
                    Entendido
                </button>
            </div>
        `;
        document.body.appendChild(modal);
    } else {
        modal.classList.remove('hidden');
    }
};

document.addEventListener('click', function (e) {
    const link = e.target.closest('a[href*="pago.html"]');
    if (link) {
        const isDemo = (sessionStorage.getItem('is_demo_user') === 'true') ||
            (sessionStorage.getItem('agendatina_demo_alert') === 'true');
        if (isDemo) {
            e.preventDefault();
            window.showDemoPaymentNoticeModal();
        }
    }
});

// --- GRÁFICO SEMANAL (CHART.JS) ---
function loadDashboardChart(chartColor) {
    const ctx = document.getElementById('weeklyChart');
    if (!ctx) return;

    // Cargar Chart.js dinámicamente solo si no está en el HTML
    if (typeof Chart === 'undefined') {
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/chart.js';
        script.onload = () => renderWeeklyChart(ctx, chartColor);
        document.head.appendChild(script);
    } else {
        renderWeeklyChart(ctx, chartColor);
    }
}

function renderWeeklyChart(ctx, chartColor) {
    fetch('backend/obtener_agenda.php')
        .then(res => res.json())
        .then(data => {
            if (data && data.error) return;
            if (!Array.isArray(data)) return;

            const days = [];
            const counts = [];
            const labels = [];

            // Construir los últimos 7 días (De hace 6 días a Hoy)
            for (let i = 6; i >= 0; i--) {
                const d = new Date();
                d.setDate(d.getDate() - i);
                days.push(d.toISOString().split('T')[0]);
                counts.push(0);
                // Obtener el día de la semana (ej: LUN, MAR)
                labels.push(new Intl.DateTimeFormat('es-ES', { weekday: 'short' }).format(d).toUpperCase());
            }

            // Contar los turnos que coincidan con esos días (excluyendo los bloqueos)
            data.forEach(t => {
                const idx = days.indexOf(t.fecha);
                if (idx !== -1 && t.estado !== 'bloqueado') counts[idx]++;
            });

            if (window.myWeeklyChart) window.myWeeklyChart.destroy();

            window.myWeeklyChart = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: labels,
                    datasets: [{ label: 'Turnos', data: counts, backgroundColor: chartColor, borderRadius: 6, borderSkipped: false }]
                },
                options: {
                    responsive: true, maintainAspectRatio: false,
                    scales: { y: { beginAtZero: true, ticks: { stepSize: 1, precision: 0 } }, x: { grid: { display: false } } },
                    plugins: { legend: { display: false } }
                }
            });
        }).catch(err => console.error('Error al cargar datos del gráfico:', err));
}

// Generador seguro de clave LocalStorage para notificaciones
window.getNotifStorageKey = () => {
    const identifier = (window.currentBusinessData && window.currentBusinessData.id) || (window.currentUserData && window.currentUserData.email) || 'default';
    return 'agendatina_notifs_state_' + identifier;
};

// --- LÓGICA DE NOTIFICACIONES (CAMPANITA) ---
function checkNotifications() {
    const notifList = document.getElementById('notifList');
    const notifBadge = document.getElementById('notifBadge');
    if (!notifList) return;

    // Auto-refresco en segundo plano cada 30 segundos (Tiempo real)
    if (!window.notifPollingInterval) {
        window.notifPollingInterval = setInterval(checkNotifications, 30000);
    }

    fetch('backend/obtener_agenda.php')
        .then(res => {
            if (!res.ok) throw new Error('Error en respuesta del servidor (' + res.status + ')');
            return res.json();
        })
        .then(data => {
            let notifState = JSON.parse(localStorage.getItem(window.getNotifStorageKey()) || '{}');
            let currentNotifs = [];
            if (Array.isArray(data)) {
                const businessPlan = window.currentBusinessData?.plan?.toLowerCase() || 'basico';
                const isBasic = businessPlan.includes('básico') || businessPlan.includes('basico') || businessPlan.includes('simple') || businessPlan.includes('basico');

                const pendientes = data.filter(t => t.estado === 'pendiente');
                if (pendientes.length > 0) {
                    pendientes.forEach(t => {
                        const calPage = window.currentWebData?.tipo_calendario === 'semanal' ? 'calendarioSemanal.html' : 'calendarioMensual.html';
                        const horaParam = t.hora ? `&hora=${encodeURIComponent(String(t.hora).substring(0, 5))}` : '';
                        const notifLink = isBasic
                            ? `${calPage}?date=${encodeURIComponent(t.fecha)}${horaParam}&focus=${encodeURIComponent(t.id)}`
                            : `agenda.html?tab=pendientes&date=${encodeURIComponent(t.fecha)}${horaParam}&focus=${encodeURIComponent(t.id)}`;
                        const createdTs = t.created_at
                            ? new Date(String(t.created_at).replace(/-/g, '/')).getTime()
                            : (Date.now() + (parseInt(t.id, 10) || 0));
                        currentNotifs.push({
                            id: 'turno_' + t.id,
                            icon: 'event',
                            color: 'text-primary',
                            bg: 'bg-primary/10',
                            title: `Nuevo turno: ${t.cliente_nombre || (t.nombre + ' ' + (t.apellido || ''))}`,
                            text: `Solicitud para el ${t.fecha} a las ${String(t.hora || '').substring(0, 5)} hs.`,
                            link: notifLink,
                            timestamp: !isNaN(createdTs) ? createdTs : Date.now()
                        });
                    });
                }
            }

            const cNotifs = window.currentCustomNotifs || [];
            const businessPlan = window.currentBusinessData?.plan?.toLowerCase() || 'basico';
            const isBasic = businessPlan.includes('básico') || businessPlan.includes('basico') || businessPlan.includes('simple');
            const calPage = window.currentWebData?.tipo_calendario === 'semanal' ? 'calendarioSemanal.html' : 'calendarioMensual.html';

            cNotifs.forEach(n => {
                let nLink = '#';
                let meta = null;
                try {
                    if (n.metadata_json) meta = typeof n.metadata_json === 'string' ? JSON.parse(n.metadata_json) : n.metadata_json;
                } catch (eMeta) { }

                const tituloLower = String(n.titulo || '').toLowerCase();
                const msgLower = String(n.mensaje || '').toLowerCase();
                const isClaseOrAlumnoNotif =
                    (meta && (meta.tipo === 'clase' || meta.tipo === 'reserva_clase' || meta.tipo === 'alumno' || meta.tipo === 'cupo')) ||
                    tituloLower.includes('clase') ||
                    tituloLower.includes('inscripci') ||
                    tituloLower.includes('alumno') ||
                    tituloLower.includes('alumna') ||
                    tituloLower.includes('vinculad') ||
                    tituloLower.includes('cupo') ||
                    msgLower.includes('pase de alumn') ||
                    msgLower.includes('en la clase');

                if (meta && meta.tipo === 'solicitud_eliminar_servicio' && meta.id_servicio) {
                    nLink = `servicios.html?highlight_service=${meta.id_servicio}&solicitud_eliminar=1`;
                } else if (n.titulo && n.titulo.includes('Solicitud de eliminación de servicio')) {
                    nLink = 'servicios.html?solicitud_eliminar=1';
                } else if (isClaseOrAlumnoNotif) {
                    nLink = 'clientes.html';
                } else if (n.titulo && (n.titulo.includes('Turno') || n.titulo.includes('Reserva'))) {
                    const matchDate = (n.mensaje || '').match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
                    if (matchDate) {
                        const isoDate = `${matchDate[3]}-${matchDate[2].padStart(2, '0')}-${matchDate[1].padStart(2, '0')}`;
                        nLink = isBasic ? `${calPage}?date=${isoDate}` : `agenda.html?tab=pendientes&date=${isoDate}`;
                    } else {
                        nLink = isBasic ? calPage : 'agenda.html?tab=pendientes';
                    }
                }

                let notifIcon = isClaseOrAlumnoNotif ? ((tituloLower.includes('alumno') || tituloLower.includes('vinculad')) ? 'person' : 'school') : 'campaign';
                let notifColor = isClaseOrAlumnoNotif ? ((tituloLower.includes('alumno') || tituloLower.includes('vinculad')) ? 'text-orange-500' : 'text-purple-600') : 'text-blue-500';
                let notifBg = isClaseOrAlumnoNotif ? ((tituloLower.includes('alumno') || tituloLower.includes('vinculad')) ? 'bg-orange-100' : 'bg-purple-100') : 'bg-blue-100';

                if (meta && meta.tipo === 'solicitud_eliminar_servicio') {
                    notifIcon = 'delete_sweep';
                    notifColor = 'text-red-600';
                    notifBg = 'bg-red-100';
                }

                currentNotifs.push({
                    id: 'custom_' + n.id,
                    id_reporte: n.id_reporte || null,
                    icon: notifIcon,
                    color: notifColor,
                    bg: notifBg,
                    title: n.titulo,
                    text: n.mensaje,
                    link: nLink,
                    timestamp: new Date(n.fecha ? n.fecha.replace(/-/g, '/') : Date.now()).getTime() || Date.now()
                });
            });

            if (window.currentBusinessData) {
                const status = window.currentBusinessData.estado_pago;
                // Calcular horas desde el último pago aprobado para que no se muestre por siempre
                const ultimoPagoDate = window.currentBusinessData.ultimo_pago ? new Date(window.currentBusinessData.ultimo_pago.replace(/-/g, '/')) : new Date(0);
                const diffHours = (new Date() - ultimoPagoDate) / (1000 * 60 * 60);

                if ((status === 'activo' || status === 'pagado') && diffHours < 72) {
                    currentNotifs.push({ id: 'pago_ok_' + ultimoPagoDate.getTime(), icon: 'check_circle', color: 'text-emerald-500', bg: 'bg-emerald-100', title: 'Pago Aprobado', text: 'Tu último comprobante ha sido verificado.', link: '#', timestamp: ultimoPagoDate.getTime() });
                } else if (status === 'pendiente_revision') {
                    currentNotifs.push({ id: 'pago_rev', icon: 'hourglass_empty', color: 'text-amber-500', bg: 'bg-amber-100', title: 'Pago en Revisión', text: 'Estamos verificando tu comprobante.', link: '#', timestamp: Date.now() });
                }
            }

            currentNotifs.forEach(n => {
                if (!notifState[n.id]) { notifState[n.id] = { ...n, read: false, deleted: false, time: n.timestamp || Date.now() }; }
                else { notifState[n.id].title = n.title; notifState[n.id].text = n.text; notifState[n.id].link = n.link; notifState[n.id].id_reporte = n.id_reporte; if (n.timestamp) notifState[n.id].time = n.timestamp; }
            });

            // Auto-Limpieza: Eliminamos notificaciones huérfanas (ej. de la Demo o turnos borrados) para no mezclarlas
            const validIds = currentNotifs.map(n => n.id);
            Object.keys(notifState).forEach(key => {
                if (!validIds.includes(key)) {
                    delete notifState[key];
                }
            });

            let displayNotifs = Object.values(notifState).filter(n => !n.deleted);
            displayNotifs.sort((a, b) => b.time - a.time);

            if (displayNotifs.length > 100) {
                const toDelete = displayNotifs.slice(100);
                toDelete.forEach(n => delete notifState[n.id]);
                displayNotifs = displayNotifs.slice(0, 100);
            }
            localStorage.setItem(window.getNotifStorageKey(), JSON.stringify(notifState));

            // Evitar parpadeos en el menú (No re-escribir HTML si los datos no cambiaron)
            const currentNotifHash = JSON.stringify(displayNotifs);
            if (window.lastNotifHash === currentNotifHash) return;
            window.lastNotifHash = currentNotifHash;

            notifList.innerHTML = '';
            const unreadCount = displayNotifs.filter(n => !n.read).length;

            if (unreadCount > 0 && notifBadge) {
                if (notifBadge) notifBadge.classList.remove('hidden');
            } else if (notifBadge) {
                if (notifBadge) notifBadge.classList.add('hidden');
            }

            if (displayNotifs.length > 0) {
                displayNotifs.forEach(n => {
                    const isReport = n.id_reporte || (n.title && (n.title.includes('Soporte') || n.title.includes('Reporte')));
                    const safeTitle = (n.title || '').replace(/'/g, "\\'");
                    const onClickAction = isReport
                        ? `onclick="window.abrirHiloSoporteCliente(${n.id_reporte || 0}, '${safeTitle}')"`
                        : (n.link === '#' ? '' : `onclick="window.abrirNotificacionYNavegar(event, '${n.id}', '${n.link}')"`);
                    const cursorStyle = (n.link === '#' && !isReport) ? 'cursor-default' : 'cursor-pointer hover:bg-slate-100';
                    const dot = n.read ? '' : '<span class="w-2 h-2 rounded-full bg-red-500 mt-2"></span>';

                    notifList.innerHTML += `
                    <div class="p-3 ${cursorStyle} rounded-xl transition-colors flex gap-3 items-start relative group" ${onClickAction}>
                        <div class="${n.bg} ${n.color} p-2 rounded-lg flex-shrink-0 flex items-center justify-center">
                            <span class="material-symbols-outlined text-[18px]">${n.icon}</span>
                        </div>
                        <div class="flex-1 pr-6">
                            <p class="text-sm font-bold text-slate-800">${n.title}</p>
                            <p class="text-xs text-slate-500 leading-tight mt-0.5">${n.text}</p>
                            ${isReport ? '<span class="inline-flex items-center gap-1 text-[10px] font-bold text-blue-600 mt-1.5 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100"><span class="material-symbols-outlined text-[12px]">forum</span> Ver conversación / Responder</span>' : ''}
                        </div>
                        <div class="absolute right-3 top-3 flex flex-col items-end gap-2">
                            ${dot}
                            <button onclick="deleteNotif(event, '${n.id}')" class="text-slate-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity" title="Eliminar notificación">
                                <span class="material-symbols-outlined text-[16px]">delete</span>
                            </button>
                        </div>
                    </div>`;
                });
            } else {
                notifList.innerHTML = '<div class="p-4 text-center text-sm text-slate-400">No hay notificaciones nuevas</div>';
            }
        }).catch(err => {
            // Manejo silencioso de desconexión/DNS temporal sin interrumpir el funcionamiento de la app
            if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
                console.warn('Conexión con el servidor intermitente:', err.message);
            }
        });
}

window.abrirNotificacionYNavegar = function (e, id, link) {
    if (e) {
        e.preventDefault();
        e.stopPropagation();
    }

    // 1. Marcar como leída en localStorage
    let notifState = JSON.parse(localStorage.getItem(window.getNotifStorageKey()) || '{}');
    if (notifState[id]) {
        notifState[id].read = true;
        localStorage.setItem(window.getNotifStorageKey(), JSON.stringify(notifState));
    }

    // 2. Cerrar dropdown de notificaciones
    const dropdown = document.getElementById('notifDropdown');
    if (dropdown) dropdown.classList.add('hidden');

    if (!link || link === '#') return;

    // 3. Determinar el destino correcto según el plan
    let finalLink = link;
    const businessPlan = String(window.currentBusinessData?.plan || '').toLowerCase();
    const isBasic = businessPlan.includes('básico') || businessPlan.includes('basico') || businessPlan.includes('simple');
    const isProOrPremium = businessPlan.includes('profesional') || businessPlan.includes('intermedio') || businessPlan.includes('premium') || businessPlan.includes('completo');

    const urlParts = link.split('?');
    const queryParams = new URLSearchParams(urlParts[1] || '');
    const dateVal = queryParams.get('date') || queryParams.get('fecha') || '';
    const horaVal = queryParams.get('hora') || '';
    const focusVal = queryParams.get('focus') || (id ? id.replace('turno_', '').replace('custom_', '') : '');
    const calPage = window.currentWebData?.tipo_calendario === 'semanal' ? 'calendarioSemanal.html' : 'calendarioMensual.html';
    const horaQuery = horaVal ? `&hora=${encodeURIComponent(horaVal)}` : '';

    if (id && id.startsWith('turno_')) {
        if (isBasic) {
            finalLink = `${calPage}?date=${encodeURIComponent(dateVal)}${horaQuery}&focus=${encodeURIComponent(focusVal)}`;
        } else if (isProOrPremium) {
            finalLink = `agenda.html?tab=pendientes&date=${encodeURIComponent(dateVal)}${horaQuery}&focus=${encodeURIComponent(focusVal)}`;
        }
    }

    // 4. Navegar o enfocar turno si ya estamos en la misma pantalla
    const currentPage = (window.location.pathname.split('/').pop() || 'index.html').toLowerCase();
    const targetPage = (finalLink.split('?')[0].split('/').pop() || '').toLowerCase();

    if (currentPage === targetPage) {
        window.history.pushState({}, '', finalLink);
        if (typeof checkUrlNavigationAndFocus === 'function') {
            checkUrlNavigationAndFocus();
        } else if (typeof window.enfocarTurnoEnCalendario === 'function') {
            window.enfocarTurnoEnCalendario(focusVal, dateVal, horaVal);
        } else if (typeof cal_selectDate === 'function' && dateVal) {
            const parts = dateVal.split('-');
            if (parts.length === 3) {
                cal_selectDate(new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10)));
            }
        } else {
            window.location.href = finalLink;
        }
    } else {
        window.location.href = finalLink;
    }
};

window.toggleNotifications = function (e) {
    e.stopPropagation();
    const dropdown = document.getElementById('notifDropdown');
    if (dropdown) dropdown.classList.toggle('hidden');
};

window.markAllRead = function (e) {
    if (e) e.stopPropagation();
    let notifState = JSON.parse(localStorage.getItem(window.getNotifStorageKey()) || '{}');
    Object.values(notifState).forEach(n => n.read = true);
    localStorage.setItem(window.getNotifStorageKey(), JSON.stringify(notifState));
    checkNotifications();
};

window.deleteAllNotifs = function (e) {
    if (e) e.stopPropagation();
    localStorage.setItem(window.getNotifStorageKey(), '{}');
    checkNotifications();
};

window.deleteNotif = function (e, id) {
    e.stopPropagation();
    let notifState = JSON.parse(localStorage.getItem(window.getNotifStorageKey()) || '{}');
    if (notifState[id]) {
        notifState[id].deleted = true;
        localStorage.setItem(window.getNotifStorageKey(), JSON.stringify(notifState));
        checkNotifications();
    }
};

document.addEventListener('click', () => { const dropdown = document.getElementById('notifDropdown'); if (dropdown && !dropdown.classList.contains('hidden')) { dropdown.classList.add('hidden'); } });

// Cerrar modales con tecla ESC
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        const modalsToClose = [
            { id: 'servicesModal', closeFn: () => { if (typeof closeServicesModal === 'function') closeServicesModal(); } },
            { id: 'manualTurnoModal', closeFn: () => { if (typeof closeManualTurnoModal === 'function') closeManualTurnoModal(); } },
            { id: 'confirmModal', closeFn: () => { if (typeof closeConfirm === 'function') closeConfirm(); } },
            { id: 'profileModal', closeFn: () => { if (typeof closeProfileModal === 'function') closeProfileModal(); } },
            { id: 'paymentModal', closeFn: () => { if (typeof closePaymentModal === 'function') closePaymentModal(); } },
            { id: 'webServiceModal', closeFn: () => { if (typeof closeWebModalService === 'function') closeWebModalService(); } },
            { id: 'newClientModal', closeFn: () => { if (typeof closeModal === 'function') closeModal(); } },
            { id: 'editClientModal', closeFn: () => { if (typeof closeEditModal === 'function') closeEditModal(); } },
            { id: 'editInfoModal', closeFn: () => { if (typeof closeEditInfoModal === 'function') closeEditInfoModal(); } },
            { id: 'scheduleModal', closeFn: () => { if (typeof closeScheduleModal === 'function') closeScheduleModal(); } },
            { id: 'supportModal', closeFn: () => { if (typeof closeSupportModal === 'function') closeSupportModal(); } },
            { id: 'notificationModal', closeFn: () => { if (typeof closeNotificationModal === 'function') closeNotificationModal(); } },
            { id: 'receiptModal', closeFn: () => { if (typeof closeReceiptModal === 'function') closeReceiptModal(); } },
            { id: 'calendarConfigModal', closeFn: () => { if (typeof closeCalendarConfigModal === 'function') closeCalendarConfigModal(); } },
            { id: 'confirmDeleteModal', closeFn: () => { if (typeof closeConfirmDelete === 'function') closeConfirmDelete(); } },
            { id: 'customNotifModal', closeFn: () => { if (typeof closeCustomNotifModal === 'function') closeCustomNotifModal(); } },
            { id: 'reportErrorModal', closeFn: () => { if (typeof closeReportErrorModal === 'function') closeReportErrorModal(); } }
        ];
        modalsToClose.forEach(m => {
            const el = document.getElementById(m.id);
            if (el && !el.classList.contains('hidden') && !el.classList.contains('opacity-0')) { m.closeFn(); }
        });
    }
});

// --- ANIMACIÓN DE BIENVENIDA / MODAL ---
function showWelcomeAnimation(plan, isDemo = false) {
    const overlay = document.createElement('div');
    overlay.id = 'welcomeAnimationOverlay';
    overlay.className = 'fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/80 backdrop-blur-sm transition-opacity duration-500 opacity-0';

    let planName = plan || 'Básico';
    if (!planName.toLowerCase().includes('plan')) planName = 'Plan ' + planName.charAt(0).toUpperCase() + planName.slice(1);

    let title = '¡Bienvenido a Agendatina!';
    let desc = `Hemos preparado una <strong>Guía de Inicio Rápido</strong> en tu panel para que dejes tu agenda lista en menos de 2 minutos.`;
    let icon = 'celebration';
    let iconColor = 'text-primary';
    let iconBg = 'bg-primary/10';

    if (isDemo) {
        title = 'Modo Demostración';
        desc = `Estás en una vista previa interactiva de cómo sería el <strong>Plan PREMIUM</strong>.`;
        icon = 'visibility';
        iconColor = 'text-secondary';
        iconBg = 'bg-secondary/10';
    } else {
        if (false && !document.getElementById('confettiScript')) {
            const script = document.createElement('script');
            script.id = 'confettiScript';
            script.src = 'https://cdn.jsdelivr.net/npm/canvas-confetti@1.6.0/dist/confetti.browser.min.js';
            script.onload = () => {
                confetti({ particleCount: 150, spread: 70, origin: { y: 0.6 }, zIndex: 9999 });
            };
            document.head.appendChild(script);
        } else if (false && typeof confetti === 'function') {
            confetti({ particleCount: 150, spread: 70, origin: { y: 0.6 }, zIndex: 9999 });
        }
    }

    overlay.innerHTML = `
        <div class="bg-white rounded-[2.5rem] p-10 text-center max-w-md w-full transform scale-90 transition-transform duration-500 shadow-2xl m-4">
            <div class="w-24 h-24 ${iconBg} ${iconColor} rounded-full flex items-center justify-center mx-auto mb-6">
                <span class="material-symbols-outlined text-5xl">${icon}</span>
            </div>
            <h2 class="text-3xl font-extrabold text-slate-800 mb-4 font-display">${title}</h2>
            <p class="text-slate-600 text-lg mb-8 leading-relaxed">${desc}</p>
            <button class="bg-primary hover:bg-primary/90 text-white font-bold py-3.5 px-8 rounded-xl w-full shadow-lg shadow-primary/30 transition-all hover:-translate-y-0.5" onclick="window.handleWelcomePrimaryAction(${isDemo ? 'true' : 'false'})">
                ${isDemo ? 'Entendido, explorar panel' : '¡Comenzar ahora!'}
            </button>
        </div>
    `;
    document.body.appendChild(overlay);
    void overlay.offsetWidth; overlay.classList.remove('opacity-0'); overlay.classList.add('opacity-100'); overlay.querySelector('div').classList.remove('scale-90'); overlay.querySelector('div').classList.add('scale-100');
}

function isUserInDemoMode() {
    if (sessionStorage.getItem('is_demo_user') === 'true') return true;
    if (window.currentUserData) {
        const email = (window.currentUserData.email || '').toLowerCase();
        if (email.includes('demo')) return true;
    }
    if (window.currentBusinessData) {
        const ruta = (window.currentBusinessData.ruta || '').toLowerCase();
        if (ruta.includes('demo') || window.currentBusinessData.is_demo) return true;
    }
    return false;
}

function openSupportModal() {
    if (isUserInDemoMode()) {
        if (typeof showToast === 'function') showToast('Esta función no está disponible desde una cuenta DEMO.', 'error');
        return;
    }
    const modal = document.getElementById('supportModal');
    const content = document.getElementById('supportModalContent');
    if (!modal || !content) return;
    modal.classList.remove('hidden');
    setTimeout(() => { modal.classList.remove('opacity-0'); content.classList.remove('scale-95'); }, 10);
    setTimeout(() => {
        modal.classList.remove('opacity-0');
        content.classList.remove('scale-95', 'animate-modal-pop');
        void content.offsetWidth;
        content.classList.add('animate-modal-pop');
    }, 10);
}

function closeSupportModal() {
    const modal = document.getElementById('supportModal');
    const content = document.getElementById('supportModalContent');
    if (!modal || !content) return;
    modal.classList.add('opacity-0');
    content.classList.remove('animate-modal-pop');
    content.classList.add('scale-95');
    setTimeout(() => {
        modal.classList.add('hidden');
        const form = document.getElementById('supportForm');
        if (form) form.reset();
    }, 300);
}

window.getCleanInitials = function (name) {
    if (!name || typeof name !== 'string') return 'AG';
    const clean = name.replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ ]/g, ' ').trim();
    if (!clean) return 'AG';
    const words = clean.split(/\s+/).filter(w => w.length > 0);
    if (words.length > 1) {
        return (words[0][0] + words[1][0]).toUpperCase();
    }
    return clean.substring(0, Math.min(2, clean.length)).toUpperCase();
};

function loadCustomization() {
    fetch('backend/guardar_web.php')
        .then(async res => {
            const raw = await res.text();
            try { return JSON.parse(raw); } catch (e) { return null; }
        })
        .then(data => {
            if (data && !data.error) {
                currentWebData = data;
                checkAdminGlobalSession(data);
                if (document.getElementById('profTitulo')) document.getElementById('profTitulo').value = data.titulo || '';
                if (document.getElementById('profColor1')) document.getElementById('profColor1').value = data.color_primario || '#D11149';
                if (document.getElementById('profColor2')) document.getElementById('profColor2').value = data.color_secundario || '#FC8712';
                if (document.getElementById('profileColor')) document.getElementById('profileColor').value = data.color_primario || '#D11149';

                const rawTitulo = (data.titulo || '').trim();
                const bizRealName = (window.currentBusinessData && window.currentBusinessData.nombre_fantasia) || '';
                const isDemoCfg = !!(data.is_demo === true || data.is_demo === 1 || data.is_demo === '1' || (data.ruta && (data.ruta === 'demo' || String(data.ruta).startsWith('demo-'))));
                const resolvedTitulo = (!isDemoCfg && rawTitulo === 'Agendatina Studio' && bizRealName && bizRealName !== 'Agendatina Studio')
                    ? bizRealName
                    : rawTitulo;
                const displayName = resolvedTitulo || bizRealName || 'Mi Negocio';
                const userFullName = (window.currentUserData && window.currentUserData.nombre_completo) || '';

                const dashBusinessName = document.getElementById('dashboardBusinessName');
                if (dashBusinessName) {
                    const existingBtn = document.getElementById('navSwitchBizBtn');
                    dashBusinessName.textContent = displayName;
                    if (existingBtn) {
                        dashBusinessName.insertBefore(existingBtn, dashBusinessName.firstChild);
                    }
                }

                const navBusinessName = document.getElementById('navBusinessNameText');
                if (navBusinessName && displayName) {
                    navBusinessName.textContent = displayName;
                    try {
                        if (isDemoCfg || displayName === 'Agendatina Studio' || displayName === 'Agendatina') {
                            localStorage.removeItem('cached_business_name');
                        } else {
                            localStorage.setItem('cached_business_name', displayName);
                        }
                    } catch (e) { }
                }

                const logoImg = document.getElementById('navBusinessLogoImg');
                const iconEl = document.getElementById('navBusinessIcon');
                const logoUrl = data.logo || data.url_logo;
                if (logoUrl && logoImg) {
                    logoImg.src = logoUrl;
                    logoImg.classList.remove('hidden');
                    if (iconEl) iconEl.classList.add('hidden');
                }

                if (data.color_primario && document.getElementById('navIcon')) {
                    document.getElementById('navIcon').style.color = data.color_primario;
                }
                const navBrandAccent = document.getElementById('navBrandAccent');
                if (data.color_secundario && navBrandAccent) {
                    navBrandAccent.style.color = data.color_secundario;
                }
                if ((data.color_primario || data.color_secundario) && !data.logo) {
                    const navAvatar = document.getElementById('navAvatar');
                    const c1 = data.color_primario || '#D11149';
                    const c2 = data.color_secundario || '#FC8712';
                    if (navAvatar) navAvatar.style.background = `linear-gradient(135deg, ${c1} 0%, ${c2} 100%)`;
                }
                if (data.logo && data.logo !== 'null' && data.logo !== 'undefined') {
                    const favicon = document.querySelector('link[rel="icon"]');
                    if (favicon) favicon.href = data.logo;

                    const navIcon = document.getElementById('navIcon');
                    const navLogoImg = document.getElementById('navLogoImg');
                    if (navIcon) navIcon.classList.add('hidden');
                    if (navLogoImg) { navLogoImg.src = data.logo; navLogoImg.classList.remove('hidden'); }

                    const navAvatar = document.getElementById('navAvatar');
                    if (navAvatar) {
                        const safeInitials = window.getCleanInitials(displayName);
                        navAvatar.innerHTML = `<img src="${data.logo}" class="w-full h-full object-cover" alt="Logo" onerror="this.onerror=null; this.remove(); const av=document.getElementById('navAvatar'); if(av){ av.style.background='linear-gradient(135deg, #D11149 0%, #FC8712 100%)'; av.textContent='${safeInitials}'; }">`;
                        navAvatar.style.background = 'transparent';
                    }
                } else {
                    const navAvatar = document.getElementById('navAvatar');
                    if (navAvatar) {
                        const safeInitials = window.getCleanInitials(displayName);
                        navAvatar.innerHTML = safeInitials;
                    }
                }

                if (data.color_primario || data.color_secundario || data.colores_extra_json) {
                    window.applyUserCustomColors(data.color_primario, data.color_secundario, data.colores_extra_json);
                }
                if (data.usar_fondo_degrade == 1 || data.usar_fondo_degrade === '1' || data.usar_fondo_degrade === true) {
                    document.body.setAttribute('data-degrade', '1');
                    document.body.classList.add('calendar-degrade-active');
                } else {
                    document.body.removeAttribute('data-degrade');
                    document.body.classList.remove('calendar-degrade-active');
                }
                if (data.logo && data.logo !== 'null' && data.logo !== 'undefined') {
                    // Corregir la ruta del logo si solo viene el nombre de archivo
                    const logoUrl = data.logo.includes('/') ? data.logo : `backend/uploads/logos/${data.logo}`;

                    const profilePreview = document.getElementById('profileLogoPreview');
                    if (profilePreview) { profilePreview.src = logoUrl; profilePreview.classList.remove('hidden'); }
                    const webPreview = document.getElementById('webLogoPreview');
                    if (webPreview) { webPreview.src = logoUrl; webPreview.classList.remove('hidden'); }
                }

                if (data.wpp_stats && typeof window.renderWppQuotaWidget === 'function') {
                    window.renderWppQuotaWidget(data.wpp_stats);
                }
            }
        })
        .catch(err => console.error('Error al cargar personalización:', err));
}

window.renderWppQuotaWidget = function (stats) {
    const widget = document.getElementById('wppQuotaWidget');
    if (!widget || !stats) return;

    widget.classList.remove('hidden');

    const badge = document.getElementById('wppPlanBadge');
    const ratio = document.getElementById('wppQuotaRatio');
    const progress = document.getElementById('wppProgressBar');
    const breakdown = document.getElementById('wppBreakdownContent');
    const overage = document.getElementById('wppOverageBadge');
    const counterBox = document.getElementById('wppCounterBox');

    if (badge) badge.textContent = `Plan ${stats.plan || 'Básico'}`;

    if (!stats.habilitado) {
        // Plan Básico (Sin notificaciones por WhatsApp)
        if (ratio) ratio.textContent = '0 enviadas (Deshabilitado)';
        if (progress) {
            progress.style.width = '0%';
            progress.className = 'h-full bg-slate-300 rounded-full';
        }
        if (breakdown) breakdown.innerHTML = '<strong class="text-amber-800">Plan Básico: Notificaciones por WhatsApp deshabilitadas (Solo Email).</strong> Mejora a Plan Profesional o Premium para activarlas.';
        if (overage) overage.classList.add('hidden');
        if (counterBox) counterBox.className = 'w-full sm:w-auto min-w-[240px] bg-amber-50/70 border border-amber-200/70 p-3.5 rounded-2xl';
        return;
    }

    // Plan Profesional o Premium
    const usados = stats.usados || 0;
    const limite = stats.limite_total || 50;
    const pct = Math.min(100, Math.round((usados / limite) * 100));

    if (ratio) ratio.textContent = `${usados} / ${limite} enviadas`;
    if (progress) {
        progress.style.width = `${pct}%`;
        if (usados > limite) {
            progress.className = 'h-full bg-purple-600 rounded-full animate-pulse';
        } else if (pct >= 85) {
            progress.className = 'h-full bg-amber-500 rounded-full';
        } else {
            progress.className = 'h-full bg-emerald-500 rounded-full';
        }
    }

    const extraProfs = stats.extra_profesionales || 0;
    if (breakdown) {
        const bonusTxt = extraProfs > 0 ? ` + ${stats.bonus} por ${extraProfs} profesional(es) extra` : '';
        breakdown.textContent = `${stats.base} base${bonusTxt} = ${limite} WhatsApps/mes bolsa total del negocio`;
    }

    if (overage) {
        if (stats.excedentes > 0) {
            overage.textContent = `⚠️ Excedente: ${stats.excedentes} WPP extra ($${stats.costo_extra_ars.toLocaleString('es-AR')} ARS a abonar a fin de mes)`;
            overage.classList.remove('hidden');
        } else {
            overage.classList.add('hidden');
        }
    }
};

window.syncDashboardPaymentTransferInfo = function (cfg) {
    if (!cfg) return;
    const aliasEl = document.getElementById('dashPagoAlias');
    const titularEl = document.getElementById('dashPagoTitular');
    const cbuRow = document.getElementById('dashPagoCbuRow');
    const cbuEl = document.getElementById('dashPagoCbu');
    if (aliasEl && cfg.pago_alias) aliasEl.textContent = String(cfg.pago_alias).trim();
    if (titularEl && cfg.pago_titular) titularEl.textContent = String(cfg.pago_titular).trim();
    if (cbuRow && cbuEl) {
        const cbuVal = cfg.pago_cbu ? String(cfg.pago_cbu).trim() : '';
        if (cbuVal) {
            cbuEl.textContent = cbuVal;
            cbuRow.classList.remove('hidden');
        } else {
            cbuRow.classList.add('hidden');
        }
    }
};

function openPaymentModal() {
    const modal = document.getElementById('paymentModal');
    const content = document.getElementById('paymentModalContent');
    if (!modal || !content) return;
    if (window.globalPricesData && window.globalPricesData.pago_alias) {
        window.syncDashboardPaymentTransferInfo(window.globalPricesData);
    } else {
        fetch('backend/obtener_precios.php').then(r => r.json()).then(res => {
            if (res && res.success && res.data) {
                window.globalPricesData = Object.assign(window.globalPricesData || {}, res.data);
                window.syncDashboardPaymentTransferInfo(res.data);
            }
        }).catch(() => {});
    }
    modal.classList.remove('hidden');
    setTimeout(() => { modal.classList.remove('opacity-0'); content.classList.remove('scale-95'); }, 10);
    setTimeout(() => {
        modal.classList.remove('opacity-0');
        content.classList.remove('scale-95', 'animate-modal-pop');
        void content.offsetWidth;
        content.classList.add('animate-modal-pop');
    }, 10);
}

function closePaymentModal() {
    const modal = document.getElementById('paymentModal');
    const content = document.getElementById('paymentModalContent');
    if (!modal || !content) return;
    modal.classList.add('opacity-0');
    content.classList.remove('animate-modal-pop');
    content.classList.add('scale-95');
    setTimeout(() => {
        modal.classList.add('hidden');
        const form = document.getElementById('receiptForm');
        if (form) form.reset();
        document.getElementById('paymentFormContainer').classList.remove('hidden');
        document.getElementById('paymentSuccessMessage').classList.add('hidden');
        document.getElementById('paymentSuccessMessage').classList.remove('flex');
    }, 300);
}

window.openProfileModal = function () {
    const modal = document.getElementById('profileModal');
    const content = document.getElementById('profileModalContent');
    if (!modal || !content) return;

    // Configurar estadísticas del perfil
    const statConf = document.getElementById('statConf');
    const statPend = document.getElementById('statPend');
    const statTotal = document.getElementById('statTotal');
    const totalConf = window.currentStats ? window.currentStats.reduce((a, b) => a + (parseInt(b.confirmados) || 0), 0) : 0;
    const totalPend = window.currentStats ? window.currentStats.reduce((a, b) => a + (parseInt(b.pendientes) || 0), 0) : 0;

    if (statConf) statConf.textContent = totalConf;
    if (statPend) statPend.textContent = totalPend;
    if (statTotal) statTotal.textContent = totalConf + totalPend;

    // Configurar botón de comprobante en perfil
    const receiptContainer = document.getElementById('profileReceiptContainer');
    const btnReceipt = document.getElementById('btnProfileViewReceipt');
    if (receiptContainer && window.currentBusinessData) {
        if (window.currentBusinessData.comprobante) {
            receiptContainer.classList.remove('hidden');
            if (btnReceipt) {
                btnReceipt.onclick = () => window.verComprobanteModal(window.currentBusinessData.comprobante);
            }
        } else {
            receiptContainer.classList.add('hidden');
        }
    }

    modal.classList.remove('hidden');
    if (window.currentUserData) {
        document.getElementById('profileName').value = window.currentUserData.nombre_completo || '';
        const isProfProfileModal = (window.currentUserData.rol === 'profesional' || window.currentUserData.rol_en_local === 'profesional');
        ['profileLogo', 'profileColor', 'profileColorSecundario'].forEach(elId => {
            const box = document.getElementById(elId)?.closest('#profileForm .grid > div');
            if (box) {
                box.classList.toggle('hidden', isProfProfileModal);
            }
        });

        const secSection = document.getElementById('securitySection');
        if (secSection) {
            if (window.currentUserData.email === 'demo@agendatina.site' || (window.currentUserData.nombre_completo && window.currentUserData.nombre_completo.includes('DEMO'))) {
                secSection.classList.add('hidden');
            } else {
                secSection.classList.remove('hidden');
            }
        }
    }

    // Cargar estadísticas para el modal
    fetch('backend/obtener_agenda.php')
        .then(res => res.json())
        .then(data => {
            if (Array.isArray(data)) {
                let total = data.length;
                let confirmados = data.filter(t => t.estado === 'confirmado').length;
                let pendientes = data.filter(t => t.estado === 'pendiente').length;

                const statTotal = document.getElementById('statTotal');
                const statConf = document.getElementById('statConf');
                const statPend = document.getElementById('statPend');

                if (statTotal) statTotal.textContent = total + " turnos";
                if (statConf) statConf.textContent = confirmados + " turnos";
                if (statPend) statPend.textContent = pendientes + " turnos";
            }

        }).catch(err => console.error('Error stats:', err));

    modal.classList.remove('hidden');
    setTimeout(() => { modal.classList.remove('opacity-0'); content.classList.remove('scale-95'); }, 10);
    setTimeout(() => {
        modal.classList.remove('opacity-0');
        content.classList.remove('scale-95', 'animate-modal-pop');
        void content.offsetWidth;
        content.classList.add('animate-modal-pop');
    }, 10);
}

function closeProfileModal() {
    const modal = document.getElementById('profileModal');
    const content = document.getElementById('profileModalContent');
    if (!modal || !content) return;
    modal.classList.add('opacity-0');
    content.classList.remove('animate-modal-pop');
    content.classList.add('scale-95');
    setTimeout(() => {
        modal.classList.add('hidden');
        const form = document.getElementById('profileForm');
        if (form) form.reset();
        document.getElementById('profileMessage').classList.add('hidden');
    }, 300);
}

function applyCalendarConfigToForm(c) {
    if (!c) return;
    const busTitle = c.nombre_fantasia || c.nombre_negocio || c.titulo || (window.currentBusinessData && window.currentBusinessData.nombre_fantasia) || 'Agendatina';
    if (busTitle) {
        const navEl = document.getElementById('navBusinessNameText') || document.getElementById('navBusinessName');
        if (navEl) navEl.textContent = busTitle;
    }
    const logoImg = document.getElementById('navBusinessLogoImg');
    const iconEl = document.getElementById('navBusinessIcon');
    const logoUrl = c.url_logo || c.logo;
    if (logoUrl && logoImg) {
        logoImg.src = logoUrl;
        logoImg.classList.remove('hidden');
        if (iconEl) iconEl.classList.add('hidden');
    }
    const ha = c.hora_apertura ? c.hora_apertura.substring(0, 5) : '09:00';
    const hc = c.hora_cierre ? c.hora_cierre.substring(0, 5) : '18:00';
    if (document.getElementById('configHoraApertura')) document.getElementById('configHoraApertura').value = ha;
    if (document.getElementById('configHoraCierre')) document.getElementById('configHoraCierre').value = hc;
    if (document.getElementById('configHoraDescansoInicio')) document.getElementById('configHoraDescansoInicio').value = c.hora_descanso_inicio ? c.hora_descanso_inicio.substring(0, 5) : '';
    if (document.getElementById('configHoraDescansoFin')) document.getElementById('configHoraDescansoFin').value = c.hora_descanso_fin ? c.hora_descanso_fin.substring(0, 5) : '';

    if (c.dias_trabajo !== undefined) {
        const diasArr = c.dias_trabajo.split(',');
        document.querySelectorAll('input[name="dias_trabajo"]').forEach(cb => {
            cb.checked = diasArr.includes(cb.value);
        });
    } else {
        const defaultDays = ['1', '2', '3', '4', '5', '6'];
        document.querySelectorAll('input[name="dias_trabajo"]').forEach(cb => {
            cb.checked = defaultDays.includes(cb.value);
        });
    }
    if (document.getElementById('configSimultaneos')) document.getElementById('configSimultaneos').value = c.turnos_simultaneos || 'no';
    if (document.getElementById('configConfirmacionAutomatica')) document.getElementById('configConfirmacionAutomatica').value = c.confirmacion_automatica || 'no';
    if (document.getElementById('configMetodosPago')) document.getElementById('configMetodosPago').value = c.metodos_pago || '';
    if (document.getElementById('configLimiteEliminacion')) document.getElementById('configLimiteEliminacion').value = c.limite_eliminacion_dias !== undefined ? c.limite_eliminacion_dias : 0;

    const tipoCalVal = c.tipo_calendario || 'clasico';
    const calRadio = document.querySelector(`input[name="tipo_calendario"][value="${tipoCalVal}"]`);
    if (calRadio) calRadio.checked = true;

    const degradeCb = document.getElementById('configFondoDegrade');
    if (degradeCb) {
        degradeCb.checked = (c.usar_fondo_degrade == 1 || c.usar_fondo_degrade === '1' || c.usar_fondo_degrade === true);
    }

    const ant = parseInt(c.anticipacion_turno_min || 0, 10);
    if (document.getElementById('configAnticipacionMin')) document.getElementById('configAnticipacionMin').value = ant;
    if (document.getElementById('configAnticipacionH')) document.getElementById('configAnticipacionH').value = Math.floor(ant / 60);
    if (document.getElementById('configAnticipacionM')) document.getElementById('configAnticipacionM').value = ant % 60;

    const selectInterval = document.getElementById('configIntervalo');
    if (selectInterval) {
        const valInter = c.intervalo_turnos ? c.intervalo_turnos.toString() : 'servicio';
        const validOpts = ['servicio', '15', '30', '45', '60', '90', '120'];
        if (validOpts.includes(valInter)) {
            selectInterval.value = valInter;
            if (document.getElementById('divIntervaloCustom')) document.getElementById('divIntervaloCustom').classList.add('hidden');
        } else {
            selectInterval.value = 'custom';
            if (document.getElementById('divIntervaloCustom')) document.getElementById('divIntervaloCustom').classList.remove('hidden');
            if (document.getElementById('inputIntervaloCustom')) document.getElementById('inputIntervaloCustom').value = valInter;
        }

        if (typeof window.updateIntervalHelpText === 'function') {
            window.updateIntervalHelpText();
        }
    }
    const radioCal = document.querySelector(`input[name="tipo_calendario"][value="${c.tipo_calendario || 'clasico'}"]`);
    if (radioCal) {
        radioCal.checked = true;
    }
}

window.handleWelcomePrimaryAction = function (isDemo) {
    const welcomeOverlay = document.getElementById('welcomeAnimationOverlay');
    if (welcomeOverlay) {
        welcomeOverlay.classList.remove('opacity-100');
        welcomeOverlay.classList.add('opacity-0');
        setTimeout(() => welcomeOverlay.remove(), 300);
    } else {
        const overlays = document.querySelectorAll('.fixed.inset-0.z-\\[100\\]:not(#firstSetupModal):not(#bookingSuccessModal)');
        overlays.forEach(overlay => {
            overlay.classList.remove('opacity-100');
            overlay.classList.add('opacity-0');
            setTimeout(() => overlay.remove(), 300);
        });
    }
    // Iniciar el Tour Virtual automáticamente al cerrar la bienvenida
    setTimeout(() => {
        if (typeof window.startTour === 'function') window.startTour();
    }, 350);
}

window.closeCalendarConfigModal = function () {
    const modal = document.getElementById('calendarConfigModal');
    const content = document.getElementById('calendarConfigModalContent');
    if (!modal || !content) return;
    modal.classList.add('opacity-0');
    content.classList.remove('animate-modal-pop');
    content.classList.add('scale-95');
    setTimeout(() => { modal.classList.add('hidden'); }, 300);
}

window.toggleProfPasswordVisibility = function (inputId, btn) {
    const input = document.getElementById(inputId);
    if (!input) return;
    const icon = btn ? btn.querySelector('.material-symbols-outlined') : null;
    if (input.type === 'password') {
        input.type = 'text';
        if (icon) icon.textContent = 'visibility_off';
    } else {
        input.type = 'password';
        if (icon) icon.textContent = 'visibility';
    }
};

window.openObligatoryPasswordModal = function () {
    let modal = document.getElementById('modalCambiarPasswordObligatorio');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'modalCambiarPasswordObligatorio';
        modal.className = 'fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[300] hidden flex items-center justify-center p-4';
        modal.innerHTML = `
            <div class="bg-white rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl relative text-center border border-purple-100 animate-in fade-in zoom-in duration-300">
                <div class="w-16 h-16 rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center mx-auto mb-4 border border-purple-200 shadow-xs">
                    <span class="material-symbols-outlined text-3xl">lock_reset</span>
                </div>
                <h3 class="text-xl sm:text-2xl font-extrabold text-slate-800 mb-2 font-display">Actualiza tu Contraseña</h3>
                <p class="text-xs sm:text-sm text-slate-500 mb-6 leading-relaxed">
                    Has ingresado a tu cuenta de profesional por primera vez. Por tu seguridad, establece tu contraseña personal para reemplazar la inicial.
                </p>

                <form id="formCambiarPasswordObligatorio" onsubmit="window.handleCambiarPasswordObligatorio(event)" class="space-y-4 text-left">
                    <div>
                        <label class="block text-xs font-bold text-slate-700 mb-1">Nueva Contraseña</label>
                        <div class="relative">
                            <input type="password" id="inputNuevaPasswordProf" required minlength="6" placeholder="Mínimo 6 caracteres" class="w-full bg-slate-50 border border-slate-200 rounded-xl pl-4 pr-11 py-3 text-sm focus:ring-2 focus:ring-purple-500 outline-none">
                            <button type="button" onclick="toggleProfPasswordVisibility('inputNuevaPasswordProf', this)" class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1" title="Ver contraseña">
                                <span class="material-symbols-outlined text-[20px]">visibility</span>
                            </button>
                        </div>
                    </div>
                    <div>
                        <label class="block text-xs font-bold text-slate-700 mb-1">Confirmar Nueva Contraseña</label>
                        <div class="relative">
                            <input type="password" id="inputConfirmarPasswordProf" required minlength="6" placeholder="Repite tu contraseña" class="w-full bg-slate-50 border border-slate-200 rounded-xl pl-4 pr-11 py-3 text-sm focus:ring-2 focus:ring-purple-500 outline-none">
                            <button type="button" onclick="toggleProfPasswordVisibility('inputConfirmarPasswordProf', this)" class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1" title="Ver contraseña">
                                <span class="material-symbols-outlined text-[20px]">visibility</span>
                            </button>
                        </div>
                    </div>

                    <div id="msgCambiarPasswordProf" class="hidden text-xs font-bold p-3 rounded-xl text-center"></div>

                    <button type="submit" id="btnSubmitCambiarPasswordProf" class="w-full bg-purple-600 hover:bg-purple-700 text-white font-extrabold py-3.5 rounded-xl shadow-lg shadow-purple-600/20 text-sm transition-all flex items-center justify-center gap-2 mt-2">
                        <span class="material-symbols-outlined text-[18px]">verified_user</span> Guardar Nueva Contraseña
                    </button>
                </form>
            </div>
        `;
        document.body.appendChild(modal);
    }
    modal.classList.remove('hidden');
};

window.handleCambiarPasswordObligatorio = function (e) {
    e.preventDefault();
    const pass1 = document.getElementById('inputNuevaPasswordProf')?.value || '';
    const pass2 = document.getElementById('inputConfirmarPasswordProf')?.value || '';
    const msgEl = document.getElementById('msgCambiarPasswordProf');
    const btn = document.getElementById('btnSubmitCambiarPasswordProf');

    if (pass1 !== pass2) {
        if (msgEl) {
            msgEl.textContent = 'Las contraseñas no coinciden. Por favor verifica los datos.';
            msgEl.className = 'text-xs font-bold p-3 rounded-xl text-center bg-red-100 text-red-700 border border-red-200 block';
        }
        return;
    }

    if (pass1.length < 6) {
        if (msgEl) {
            msgEl.textContent = 'La contraseña debe tener al menos 6 caracteres.';
            msgEl.className = 'text-xs font-bold p-3 rounded-xl text-center bg-red-100 text-red-700 border border-red-200 block';
        }
        return;
    }

    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span class="material-symbols-outlined animate-spin text-[18px]">refresh</span> Guardando...';
    }

    fetch('backend/cambiar_password_profesional.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nueva_password: pass1 })
    })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                if (msgEl) {
                    msgEl.textContent = '¡Contraseña actualizada con éxito!';
                    msgEl.className = 'text-xs font-bold p-3 rounded-xl text-center bg-emerald-100 text-emerald-800 border border-emerald-200 block';
                }
                if (typeof showToast === 'function') showToast('Contraseña actualizada correctamente.', 'success');
                setTimeout(() => {
                    const modal = document.getElementById('modalCambiarPasswordObligatorio');
                    if (modal) modal.classList.add('hidden');
                }, 1200);
            } else {
                if (msgEl) {
                    msgEl.textContent = data.error || 'Error al actualizar la contraseña.';
                    msgEl.className = 'text-xs font-bold p-3 rounded-xl text-center bg-red-100 text-red-700 border border-red-200 block';
                }
            }
        })
        .catch(err => {
            if (msgEl) {
                msgEl.textContent = 'Error de conexión. Inténtalo nuevamente.';
                msgEl.className = 'text-xs font-bold p-3 rounded-xl text-center bg-red-100 text-red-700 border border-red-200 block';
            }
        })
        .finally(() => {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = '<span class="material-symbols-outlined text-[18px]">verified_user</span> Guardar Nueva Contraseña';
            }
        });
};

window.closeContactSuccessModal = function () {
    const modal = document.getElementById('contactSuccessModal');
    const content = document.getElementById('contactSuccessModalContent');
    if (modal && content) {
        modal.classList.add('opacity-0');
        content.classList.remove('animate-modal-pop');
        content.classList.add('scale-95');
        setTimeout(() => { modal.classList.add('hidden'); }, 300);
    }
}

window.closeBookingSuccessModal = function () {
    const modal = document.getElementById('bookingSuccessModal');
    const content = document.getElementById('bookingSuccessModalContent');
    if (modal && content) {
        modal.classList.add('opacity-0');
        content.classList.remove('animate-modal-pop');
        content.classList.add('scale-95');
        setTimeout(() => { modal.classList.add('hidden'); window.location.reload(); }, 300);
    }
}

// ==========================================
// LÓGICA PARA REPORTE DE ERRORES AL SUPERADMIN
// ==========================================
window.openReportErrorModal = function (segment) {
    let modal = document.getElementById('reportErrorModal');
    if (!modal) {
        const div = document.createElement('div');
        div.innerHTML = `
        <div id="reportErrorModal" class="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[99999] hidden flex items-center justify-center p-3 sm:p-4 overflow-y-auto opacity-0 transition-opacity duration-300">
            <div class="bg-white rounded-[2rem] sm:rounded-[2.5rem] shadow-2xl border border-slate-100 max-w-md md:max-w-2xl lg:max-w-3xl w-full p-4 sm:p-6 md:p-8 transform scale-95 transition-transform duration-300 my-auto max-h-[90vh] overflow-y-auto" id="reportErrorModalContent">
                <div class="flex justify-between items-center mb-5 border-b border-slate-100 pb-4">
                    <div class="flex items-center gap-2 text-red-600">
                        <span class="material-symbols-outlined text-2xl">bug_report</span>
                        <h3 class="font-extrabold text-lg text-slate-800">Reportar Error o Incidencia</h3>
                    </div>
                    <button onclick="closeReportErrorModal()" class="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors">
                        <span class="material-symbols-outlined text-lg">close</span>
                    </button>
                </div>
                
                <form id="reportErrorForm" onsubmit="submitReportError(event)">
                    <input type="hidden" id="reportSegment" name="segmento" value="General">
                    
                    <div class="space-y-4">
                        <div>
                            <label class="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Segmento / Módulo Afectado</label>
                            <input type="text" id="reportSegmentDisplay" class="w-full px-4 py-3 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 font-semibold text-sm cursor-not-allowed" disabled>
                        </div>
                        
                        <div>
                            <label class="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Descripción de la Incidencia / Error *</label>
                            <textarea id="reportMensaje" name="mensaje" rows="5" required class="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-medium focus:ring-2 focus:ring-red-500 outline-none transition-all resize-y min-h-[140px]" placeholder="Explica detalladamente qué problema tuviste para que el equipo técnico pueda solucionarlo rápidamente..."></textarea>
                        </div>
                    </div>
                    
                    <div class="flex gap-3 mt-6">
                        <button type="button" onclick="closeReportErrorModal()" class="flex-1 py-3 px-4 rounded-xl text-xs font-extrabold uppercase tracking-wider text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors">Cancelar</button>
                        <button type="submit" id="btnReportSubmit" class="flex-1 py-3 px-4 rounded-xl text-xs font-extrabold uppercase tracking-wider text-white bg-red-600 hover:bg-red-700 shadow-md shadow-red-500/20 transition-all flex items-center justify-center gap-1">
                            <span class="material-symbols-outlined text-[18px]">send</span> Enviar Reporte
                        </button>
                    </div>
                </form>
            </div>
        </div>`;
        document.body.appendChild(div.firstElementChild);
        modal = document.getElementById('reportErrorModal');
    }
    const content = document.getElementById('reportErrorModalContent');
    const segInput = document.getElementById('reportSegment');
    const segDisp = document.getElementById('reportSegmentDisplay');
    if (segInput) segInput.value = segment || 'General';
    if (segDisp) segDisp.value = segment || 'General';
    modal.classList.remove('hidden');
    setTimeout(() => {
        modal.classList.remove('opacity-0');
        if (content) {
            content.classList.remove('scale-95', 'animate-modal-pop');
            void content.offsetWidth;
            content.classList.add('animate-modal-pop');
        }
    }, 10);
};

window.submitReportError = function (e) {
    if (e) e.preventDefault();
    const form = document.getElementById('reportErrorForm');
    if (!form) return;
    const btn = document.getElementById('btnReportSubmit') || document.getElementById('btnReportErrorSubmit');
    const origText = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span class="material-symbols-outlined text-[18px] animate-spin">refresh</span> Enviando...';
    }

    const formData = new FormData(form);
    if (!formData.has('action')) formData.append('action', 'report_error');

    // Mapear campos en caso de que existan IDs alternativos en clientes.html u otras vistas
    const msgUser = document.getElementById('reportUserMensaje');
    if (msgUser && msgUser.value && !formData.has('mensaje')) {
        formData.append('mensaje', msgUser.value);
    }
    const ctxUser = document.getElementById('reportContextView');
    if (ctxUser && ctxUser.value && (!formData.has('segmento') || !formData.get('segmento'))) {
        formData.append('segmento', ctxUser.value);
    }

    fetch('backend/enviar_soporte.php', {
        method: 'POST',
        body: formData
    })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                if (typeof showToast === 'function') showToast('Reporte de error enviado con éxito.', 'success');
                else alert('Reporte de error enviado con éxito.');
                if (typeof closeReportErrorModal === 'function') closeReportErrorModal();
                form.reset();
            } else {
                if (typeof showToast === 'function') showToast(data.error || 'Error al enviar el reporte.', 'error');
                else alert(data.error || 'Error al enviar el reporte.');
            }
        })
        .catch(err => {
            console.error('Error al enviar reporte:', err);
            if (typeof showToast === 'function') showToast('Error de conexión al enviar el reporte.', 'error');
            else alert('Error de conexión.');
        })
        .finally(() => {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = origText;
            }
        });
};

window.closeReportErrorModal = function () {
    const modal = document.getElementById('reportErrorModal');
    const content = document.getElementById('reportErrorModalContent');
    if (!modal) return;
    modal.classList.add('opacity-0');
    content.classList.remove('animate-modal-pop');
    content.classList.add('scale-95');
    setTimeout(() => { modal.classList.add('hidden'); document.getElementById('reportErrorForm').reset(); }, 300);
};

window.renderAdminReports = function (notificaciones) {
    const listContainer = document.getElementById('adminReportsList');
    if (!listContainer) return;

    listContainer.innerHTML = '';
    if (!notificaciones || notificaciones.length === 0) {
        listContainer.innerHTML = `<div class="p-6 text-center text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-300"><span class="material-symbols-outlined text-4xl mb-2 text-slate-300">check_circle</span><p class="font-medium text-sm">Todo funciona perfecto. No hay reportes recientes.</p></div>`;
        return;
    }

    notificaciones.forEach(notif => {
        const dateObj = new Date(notif.fecha.replace(/-/g, '/'));
        const fechaFormat = dateObj.toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
        const horaFormat = dateObj.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

        listContainer.innerHTML += `
            <div class="bg-slate-50 border-l-4 border-red-500 p-4 sm:p-5 rounded-xl shadow-sm hover:shadow-md transition-shadow relative group mb-4 w-full">
                <div class="flex flex-col sm:flex-row sm:justify-between items-start gap-3 mb-3">
                    <span class="text-[10px] font-bold text-red-700 bg-red-100 px-2.5 py-1 rounded-md uppercase tracking-wider">📍 Segmento: ${notif.segmento}</span>
                    <div class="flex items-center gap-2 self-end sm:self-auto mt-2 sm:mt-0">
                        <span class="text-xs font-semibold text-slate-500 bg-white px-2 py-1 rounded-md border border-slate-200">${fechaFormat} - ${horaFormat}</span>
                        <button onclick="deleteAdminReport(${notif.id})" class="text-slate-400 hover:text-red-500 bg-white p-1 rounded-md border border-slate-200 transition-colors" title="Eliminar reporte (Ya solucionado)"><span class="material-symbols-outlined text-[16px] block">delete</span></button>
                    </div>
                </div>
                <div class="mb-3 flex items-center flex-wrap gap-2"><span class="material-symbols-outlined text-[16px] text-slate-400 shrink-0">storefront</span><span class="text-sm font-bold text-slate-700 break-all">ID del Negocio: <span class="text-primary">${notif.id_negocio || 'Usuario Desconocido'}</span></span></div>
                <div class="bg-white p-3 sm:p-4 rounded-lg border border-slate-200 text-sm text-slate-600 relative overflow-hidden"><span class="material-symbols-outlined absolute text-slate-100 text-4xl -top-2 -left-2 rotate-180 z-0">format_quote</span><p class="relative z-10 italic break-words">${notif.mensaje}</p></div>
            </div>`;
    });
};

window.deleteAdminReport = function (id) {
    if (confirm('¿Marcar como solucionado y eliminar este reporte?')) {
        fetch('backend/admin_api.php?id_reporte=' + id, { method: 'DELETE' })
            .then(res => res.json())
            .then(data => { if (data.success) { showToast('Reporte eliminado', 'success'); if (typeof loadAdminData === 'function') loadAdminData(); else window.location.reload(); } else alert(data.error || 'Error al eliminar el reporte.'); })
            .catch(() => alert('Error de conexión al eliminar.'));
    }
};

// ==========================================
// LÓGICA PARA AGENDA.HTML
// ==========================================

window.contactarWhatsApp = function (id) {
    let t = null;
    if (window.agendaData) t = window.agendaData.find(x => x.id == id);
    if (!t && typeof allAppointments !== 'undefined') t = allAppointments.find(x => x.id == id);

    if (!t) {
        showToast('No se encontró la información del turno', 'error');
        return;
    }
    let telefono = t.cliente_celular || t.celular || '';
    if (!telefono) {
        showToast('No hay número de teléfono registrado', 'error');
        return;
    }

    let nombre = t.cliente_nombre || (t.nombre + ' ' + (t.apellido || '')) || 'Cliente';
    let phone = telefono.replace(/\D/g, '');
    let negocio = window.currentBusinessData ? window.currentBusinessData.nombre_fantasia : 'nuestro local';
    let fParts = t.fecha.split('-');
    let fDisplay = fParts.length === 3 ? `${fParts[2]}/${fParts[1]}/${fParts[0]}` : t.fecha;

    let text = `Hola ${nombre}, te escribo desde ${negocio}. `;
    if (t.estado === 'pendiente') text = `Hola ${nombre}, te escribo desde ${negocio} por tu solicitud de turno para el ${fDisplay} a las ${t.hora} hs (${t.servicio}). `;
    else if (t.estado === 'confirmado') text = `Hola ${nombre}, te escribo desde ${negocio} por tu turno del ${fDisplay} a las ${t.hora} hs (${t.servicio}). `;

    let url = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank');
};

window.recordatorioWhatsApp = function (id) {
    let t = null;
    if (window.agendaData) t = window.agendaData.find(x => x.id == id);
    if (!t && typeof allAppointments !== 'undefined') t = allAppointments.find(x => x.id == id);

    if (!t) {
        showToast('No se encontró la información del turno', 'error');
        return;
    }
    let telefono = t.cliente_celular || t.celular || '';
    if (!telefono) {
        showToast('No hay número de teléfono registrado', 'error');
        return;
    }

    let nombre = t.cliente_nombre || (t.nombre + ' ' + (t.apellido || '')) || 'Cliente';
    let phone = telefono.replace(/\D/g, '');
    let text = `Hola ${nombre}, te recordamos tu turno hoy a las ${t.hora} hs. ¡Te esperamos!`;
    let url = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank');
};

window.enableImagePreview = function (input) {
    if (!input) return;
    input.addEventListener('change', function (e) {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = function (event) {
            let preview = null;
            if (input.id) preview = document.getElementById(input.id + 'Preview');
            if (!preview && input.parentElement) preview = input.parentElement.querySelector('img');
            if (preview) {
                preview.src = event.target.result;
                preview.classList.remove('hidden');
                input._previewEl = preview;
            }
        };
        reader.readAsDataURL(file);
    });
};

// ==========================================
// LÓGICA DEL CARRUSEL Y PLANES (LANDING)
// ==========================================

var carouselData = [
    {
        title: 'Plan Simple',
        desc: 'Calendario de turnos online para que tus clientes soliciten reservas de forma rápida y organizada 24/7.',
        oldPrice: '$8.889',
        price: '$8.000',
        tag: 'Ideal para comenzar',
        showOldPrice: true,
        badgeText: '-10% OFF',
        mockupDesktop: 'public/mockup_calendar_computer.png',
        mockupMobile: 'public/mockup_calendar_phone.png',
        mockupDesktopList: ['public/mockup_calendar_computer.png', 'public/mockup_calendar2_computer.png'],
        mockupMobileList: ['public/mockup_calendar_phone.png', 'public/mockup_calendar2_phone.png'],
        features: [
            'Calendario de reservas online 24/7',
            'Notificaciones automáticas por email',
            'Personalización de 2 colores base de marca',
            'Panel de Métricas y Estadísticas de demanda',
            'Bloqueo manual de días feriados y vacaciones'
        ]
    },
    {
        title: 'Plan Profesional',
        desc: 'Sistema de turnos con Agenda Virtual interactiva y página web pública de reservas personalizada.',
        oldPrice: '$11.111',
        price: '$10.000',
        tag: 'Más Elegido',
        showOldPrice: true,
        badgeText: '-10% OFF',
        mockupDesktop: 'public/mockup_miagenda_computer.png',
        mockupMobile: 'public/mockup_miagenda_phone.png',
        features: [
            'Todo lo incluido en el Plan Simple',
            'Agenda Virtual interactiva con listado de reservas',
            'Página web pública de reservas personalizada (mi-web)',
            'Personalización de 3 colores (2 base + 1 adicional)',
            'Clientes y alumnos ilimitados (por el momento)'
        ]
    },
    {
        title: 'Plan Premium',
        desc: 'Plataforma completa con Agenda Virtual, página web, módulo de cupos y clases, portal del alumno y máximo nivel de personalización.',
        oldPrice: '$16.667',
        price: '$15.000',
        tag: 'Presencia & Cupos',
        showOldPrice: true,
        badgeText: '-10% OFF',
        mockupDesktop: 'public/mockup_cuposClientes_computer.png',
        mockupMobile: 'public/mockup_cuposClientes_phone.png',
        features: [
            'Todo lo incluido en el Plan Profesional',
            'Módulo de Cupos y Portal de Alumnos (mi-cuenta)',
            'Gestión de Créditos, Pases y Vencimientos',
            'Personalización de 5 colores (2 base + 3 adicionales)',
            'Clientes y alumnos ilimitados (por el momento)'
        ]
    }
];

var showcaseSteps = [
    { planIndex: 0, mockupDesktop: 'public/mockup_calendar_computer.png', mockupMobile: 'public/mockup_calendar_phone.png' },
    { planIndex: 0, mockupDesktop: 'public/mockup_calendar2_computer.png', mockupMobile: 'public/mockup_calendar2_phone.png' },
    { planIndex: 1, mockupDesktop: 'public/mockup_miagenda_computer.png', mockupMobile: 'public/mockup_miagenda_phone.png' },
    { planIndex: 2, mockupDesktop: 'public/mockup_cuposClientes_computer.png', mockupMobile: 'public/mockup_cuposClientes_phone.png' }
];

var currentShowcaseStep = 0;
var currentCarouselIndex = 0;
var showcaseInterval = null;

// Precargar todas las imágenes de los mockups
showcaseSteps.forEach(s => {
    const d = new Image(); d.src = s.mockupDesktop;
    const m = new Image(); m.src = s.mockupMobile;
});

function renderShowcaseStep(stepIdx, animate = true) {
    const titleEl = document.getElementById('carouselTitle');
    if (!titleEl) return;

    const textContainer = document.getElementById('carouselTextContent');
    const mockupPc = document.getElementById('mockupDesktopImg');
    const mockupCel = document.getElementById('mockupMobileImg');

    const updateContent = () => {
        currentShowcaseStep = (stepIdx + showcaseSteps.length) % showcaseSteps.length;
        const step = showcaseSteps[currentShowcaseStep];
        const plan = carouselData[step.planIndex];
        currentCarouselIndex = step.planIndex;

        // Actualizar Textos y Datos del Plan
        titleEl.textContent = plan.title;

        const descEl = document.getElementById('carouselDesc');
        if (descEl) descEl.textContent = plan.desc;

        const featuresEl = document.getElementById('carouselFeatures');
        if (featuresEl && plan.features) {
            featuresEl.innerHTML = plan.features.map(f => `
                <li class="flex items-center gap-4 transition-all">
                    <span class="material-symbols-outlined text-primary">check_circle</span>
                    <span>${f}</span>
                </li>
            `).join('');
        }

        const oldPriceEl = document.getElementById('carouselOldPrice');
        const priceEl = document.getElementById('carouselPrice');
        if (oldPriceEl) oldPriceEl.textContent = plan.oldPrice;
        if (priceEl) priceEl.textContent = plan.price;

        const tagEl = document.getElementById('carouselTagText');
        if (tagEl) tagEl.textContent = plan.tag;

        // Actualizar Precios y Botón
        const carouselOldPriceContainer = document.getElementById('carouselOldPriceContainer');
        if (carouselOldPriceContainer) {
            if (plan.showOldPrice) {
                carouselOldPriceContainer.style.display = 'flex';
                const badge = carouselOldPriceContainer.querySelector('.bg-emerald-100');
                if (badge) badge.textContent = plan.badgeText;
            } else {
                carouselOldPriceContainer.style.display = 'none';
            }

            const perPersonEl = document.getElementById('carouselPerPerson');
            if (perPersonEl) {
                const planKeys = ['basic', 'inter', 'prem'];
                let currentCount = (window.numProfessionals && window.numProfessionals[planKeys[step.planIndex]]) ? window.numProfessionals[planKeys[step.planIndex]] : 1;
                if (currentCount && currentCount > 1) {
                    let numericPrice = parseInt(plan.price.replace(/[^0-9]/g, ''));
                    let perPerson = numericPrice / currentCount;
                    perPersonEl.textContent = `¡Queda en $${perPerson.toLocaleString('es-AR', { maximumFractionDigits: 0 })} por persona!`;
                    perPersonEl.classList.remove('hidden');
                } else {
                    perPersonEl.classList.add('hidden');
                }
            }
        }

        const actionBtn = document.getElementById('carouselActionBtn');
        if (actionBtn) {
            const planKeys = ['basic', 'inter', 'prem'];
            actionBtn.onclick = () => selectPlan(plan.title, planKeys[step.planIndex]);
        }

        // Actualizar Indicadores de puntos (dots)
        const dotsContainer = document.getElementById('carouselDots');
        if (dotsContainer) {
            const dots = dotsContainer.children;
            for (let i = 0; i < dots.length; i++) {
                dots[i].className = i === step.planIndex ? 'w-7 h-1.5 rounded-sm bg-primary transition-all' : 'w-2.5 h-1.5 rounded-sm bg-slate-300 transition-all';
            }
        }

        if (mockupPc) { mockupPc.src = step.mockupDesktop; mockupPc.style.opacity = '1'; }
        if (mockupCel) { mockupCel.src = step.mockupMobile; mockupCel.style.opacity = '1'; }

        if (textContainer) {
            textContainer.style.opacity = '1';
            textContainer.style.transform = 'translateY(0)';
        }
    };

    if (animate) {
        if (textContainer) {
            textContainer.style.transition = 'opacity 0.22s ease, transform 0.22s ease';
            textContainer.style.opacity = '0';
            textContainer.style.transform = 'translateY(6px)';
        }
        if (mockupPc) mockupPc.style.opacity = '0';
        if (mockupCel) mockupCel.style.opacity = '0';
        setTimeout(updateContent, 220);
    } else {
        updateContent();
    }
}

function startShowcaseTimer() {
    stopShowcaseTimer();
    const titleEl = document.getElementById('carouselTitle');
    if (!titleEl) return;

    showcaseInterval = setInterval(() => {
        renderShowcaseStep(currentShowcaseStep + 1, true);
    }, 5000);
}

function stopShowcaseTimer() {
    if (showcaseInterval) {
        clearInterval(showcaseInterval);
        showcaseInterval = null;
    }
}

window.setCarouselIndex = function (index) {
    stopShowcaseTimer();
    let targetStep = 0;
    if (index === 0) targetStep = 0;
    else if (index === 1) targetStep = 2;
    else if (index === 2) targetStep = 3;

    renderShowcaseStep(targetStep, true);
    startShowcaseTimer();
};

window.selectPlan = function (planName, planKey = 'inter') {
    let count = (window.numProfessionals && window.numProfessionals[planKey]) ? window.numProfessionals[planKey] : 1;
    window.location.href = `registro.html?plan=${encodeURIComponent(planName)}&profs=${count}`;
};

window.resetForm = function () {
    const planBox = document.getElementById('planSelectionBox');
    const inputPlan = document.getElementById('inputPlan');
    if (planBox) planBox.classList.add('hidden');
    if (inputPlan) inputPlan.value = '';
};
// ==========================================
// INICIALIZACIÓN GENERAL AL CARGAR EL DOM
// ==========================================
document.addEventListener('DOMContentLoaded', () => {

    // --- Formularios de Reporte de Error y Soporte ---
    const reportForm = document.getElementById('reportErrorForm');
    if (reportForm) {
        reportForm.addEventListener('submit', function (e) {
            e.preventDefault();
            const btn = document.getElementById('btnReportSubmit');
            const orig = btn.innerHTML;
            btn.disabled = true; btn.innerHTML = 'Enviando...';

            const formData = new FormData(this);
            formData.append('action', 'report_error');

            fetch('backend/enviar_soporte.php', { method: 'POST', body: formData })
                .then(res => res.json())
                .then(data => {
                    if (data.success) {
                        if (typeof showToast === 'function') showToast('Reporte enviado con éxito.', 'success');
                        if (typeof closeReportErrorModal === 'function') closeReportErrorModal();
                        this.reset();
                    } else {
                        if (typeof showToast === 'function') showToast(data.error || 'Error al enviar reporte.', 'error');
                    }
                }).catch(() => {
                    if (typeof showToast === 'function') showToast('Error de conexión.', 'error');
                }).finally(() => { btn.disabled = false; btn.innerHTML = orig; });
        });
    }

    const supportForm = document.getElementById('supportForm');
    if (supportForm) {
        supportForm.addEventListener('submit', function (e) {
            e.preventDefault();
            const btn = document.getElementById('btnSupportSubmit');
            const orig = btn.innerHTML;
            btn.disabled = true; btn.innerHTML = 'Enviando...';

            const formData = new FormData(this);
            formData.append('action', 'support_message');
            formData.append('segmento', 'Soporte y Sugerencias');

            fetch('backend/enviar_soporte.php', { method: 'POST', body: formData })
                .then(res => res.json())
                .then(data => {
                    if (data.success) {
                        if (typeof showToast === 'function') showToast('Mensaje enviado con éxito.', 'success');
                        if (typeof closeSupportModal === 'function') closeSupportModal();
                        this.reset();
                    } else {
                        if (typeof showToast === 'function') showToast(data.error || 'Error al enviar mensaje.', 'error');
                    }
                }).catch(() => {
                    if (typeof showToast === 'function') showToast('Error de conexión.', 'error');
                }).finally(() => { btn.disabled = false; btn.innerHTML = orig; });
        });
    }

    // --- Formulario de Contacto en Landing (Validaciones Visuales y AJAX) ---
    const mainContactForm = document.getElementById('mainContactForm');
    if (mainContactForm) {
        mainContactForm.addEventListener('submit', function (e) {
            e.preventDefault(); // Interceptamos siempre para validar antes de enviar

            let isValid = true;
            const requiredFields = this.querySelectorAll('[required]');

            requiredFields.forEach(field => {
                const isEmpty = !field.value.trim();
                const isInvalidEmail = field.type === 'email' && field.value.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(field.value);

                if (isEmpty || isInvalidEmail) {
                    isValid = false;
                    field.classList.remove('border-slate-200');
                    field.classList.add('border-red-500', 'bg-red-50', 'placeholder-red-300');

                    // Evento para limpiar el error visual en cuanto el usuario empiece a escribir
                    field.addEventListener('input', function () {
                        this.classList.remove('border-red-500', 'bg-red-50', 'placeholder-red-300');
                        this.classList.add('border-slate-200');
                    }, { once: true });
                }
            });

            const msgDiv = document.getElementById('contactMessage');
            if (!isValid) {
                if (msgDiv) {
                    msgDiv.innerHTML = '<span class="material-symbols-outlined align-middle text-[18px]">error</span> Por favor, completa correctamente los campos en rojo.';
                    msgDiv.classList.remove('hidden');
                    msgDiv.classList.add('bg-red-100', 'text-red-800');
                }
            } else {
                if (msgDiv) msgDiv.classList.add('hidden');

                const btn = document.getElementById('submitBtn');
                const origText = btn.innerHTML;
                if (btn) {
                    btn.disabled = true;
                    btn.innerHTML = '<span class="material-symbols-outlined animate-spin text-[20px] align-middle mr-2">refresh</span> Enviando...';
                }

                // Aquí puedes reemplazar este bloque setTimeout con tu fetch() real hacia tu enviador de correos PHP
                setTimeout(() => {
                    const modal = document.getElementById('contactSuccessModal');
                    const content = document.getElementById('contactSuccessModalContent');
                    if (modal && content) { modal.classList.remove('hidden'); setTimeout(() => { modal.classList.remove('opacity-0'); content.classList.remove('scale-95'); }, 10); }

                    this.reset();
                    window.resetForm(); // Oculta la caja de plan seleccionado
                    if (btn) { btn.disabled = false; btn.innerHTML = origText; }
                }, 1500); // Retraso simulado de 1.5 segundos
            }
        });
    }

    // --- Inicializador del Modal de Confirmación Global ---
    if (document.getElementById('btnAcceptConfirm') && typeof window.ensureConfirmModal === 'function') {
        window.ensureConfirmModal();
    }

    // --- Enrutador de inicialización por página ---
    // Cada archivo modular (agenda.js, calendario.js, etc.) tendrá su propio
    // listener 'DOMContentLoaded' para ejecutar su lógica específica.
    // Este archivo principal solo provee las herramientas comunes.

    // --- Parámetros de URL ---
    const dateParam = new URLSearchParams(window.location.search).get('date');
    if (dateParam && typeof cal_selectDate === 'function') {
        setTimeout(() => {
            const [y, m, d] = dateParam.split('-');
            const dObj = new Date(y, m - 1, d);
            cal_selectDate(dObj);
        }, 800);
    }

    if (typeof enableImagePreview === 'function') {
        document.querySelectorAll('input[type="file"]').forEach(enableImagePreview);
    }

    // --- Inicialización del Carrusel (Landing Page) ---
    window.calcPremiumAlumnosPricing = function (totalAlumnos, cfg = null) {
        const pData = cfg || window.pricingData || window.globalPricesData || {};
        const rawPVal = parseFloat(pData.precio_premium);
        const rawBase = (!isNaN(rawPVal) && rawPVal > 0 && Math.round(rawPVal) !== 16667) ? rawPVal : 35000;

        let baseDiscPct = (pData.descuento_porcentaje !== undefined && pData.descuento_porcentaje !== null)
            ? parseInt(pData.descuento_porcentaje, 10)
            : 10;
        if (isNaN(baseDiscPct) || baseDiscPct < 0) baseDiscPct = 0;
        if (pData.descuento_hasta) {
            const exp = new Date(String(pData.descuento_hasta).replace(/-/g, '/'));
            if (!isNaN(exp.getTime()) && exp < new Date()) baseDiscPct = 0;
        }
        const base = Math.round(rawBase * (100 - baseDiscPct) / 100);

        const incl = parseInt(pData.alumnos_incluidos_premium, 10) || 100;
        const unitBase = (pData.precio_alumno_extra_premium !== undefined && pData.precio_alumno_extra_premium !== null)
            ? (parseFloat(pData.precio_alumno_extra_premium) || 1000)
            : 1000;
        const totalAlu = Math.max(incl, parseInt(totalAlumnos, 10) || incl);
        const extraCount = Math.max(0, totalAlu - incl);

        let discPct = 0;
        if (extraCount > 0) {
            const d100 = pData.prem_desc_100_200 !== undefined ? parseInt(pData.prem_desc_100_200, 10) : 20;
            const d300 = pData.prem_desc_300_400 !== undefined ? parseInt(pData.prem_desc_300_400, 10) : 30;
            const d400 = pData.prem_desc_400_500 !== undefined ? parseInt(pData.prem_desc_400_500, 10) : 40;
            const d500 = pData.prem_desc_500_600 !== undefined ? parseInt(pData.prem_desc_500_600, 10) : 50;
            if (totalAlu >= 500) discPct = isNaN(d500) ? 50 : d500;
            else if (totalAlu >= 400) discPct = isNaN(d400) ? 40 : d400;
            else if (totalAlu >= 300) discPct = isNaN(d300) ? 30 : d300;
            else discPct = isNaN(d100) ? 20 : d100;
            discPct = Math.min(50, Math.max(0, discPct));
        }

        const unitFinal = Math.round(unitBase * (100 - discPct) / 100);
        const extraCost = Math.round(extraCount * unitFinal);
        const oldTotal = Math.round(rawBase + (extraCount * unitBase));
        const finalTotal = Math.round(base + extraCost);
        return { rawBase, baseDiscPct, base, incl, totalAlu, extraCount, unitBase, discPct, unitFinal, extraCost, oldTotal, finalTotal };
    };

    if (document.getElementById('carouselTitle')) {
        window.numProfessionals = { basic: 1, inter: 1, prem: 1 };
        window.numPremiumAlumnos = 100;
        window.pricingData = {
            precio_basico: 8889,
            precio_intermedio: 11111,
            precio_premium: 35000,
            alumnos_incluidos_premium: 100,
            precio_alumno_extra_premium: 1000,
            prem_desc_100_200: 20,
            prem_desc_300_400: 30,
            prem_desc_400_500: 40,
            prem_desc_500_600: 50,
            descuento_porcentaje: 10,
            dias_prueba_defecto: 30
        };

        window.updatePremAlumnosCount = function (delta) {
            const pData = window.pricingData || {};
            const baseAlu = parseInt(pData.alumnos_incluidos_premium, 10) || 100;
            let nextVal = (parseInt(window.numPremiumAlumnos, 10) || baseAlu) + delta;
            if (nextVal < baseAlu) nextVal = baseAlu;
            if (nextVal > 600) nextVal = 600;
            window.numPremiumAlumnos = nextVal;
            const disp = document.getElementById('alumnosCountDisplay_prem');
            if (disp) disp.textContent = String(nextVal);
            window.renderPricing();
        };

        window.updateProfCount = function (change, planKey) {
            let currentVal = window.numProfessionals[planKey] || 1;

            // Si ya tiene 5 profesionales y sigue haciendo clic en +, llevar a la sección de contacto
            if (change > 0 && currentVal >= 5) {
                const planNames = { basic: 'Plan Simple', inter: 'Plan Profesional', prem: 'Plan Premium' };
                const planName = planNames[planKey] || 'Agendatina';

                const contactSection = document.getElementById('contacto');
                if (contactSection) {
                    contactSection.scrollIntoView({ behavior: 'smooth' });

                    const msgInput = document.querySelector('#mainContactForm textarea[name="mensaje"]') || document.querySelector('textarea[name="mensaje"]');
                    if (msgInput) {
                        msgInput.value = `¡Hola! Me interesa contratar el ${planName} para un equipo de más de 5 profesionales. Quisiera recibir una propuesta y cotización a medida para mi negocio.`;
                        setTimeout(() => {
                            msgInput.focus();
                        }, 600);
                    }

                    if (typeof showToast === 'function') {
                        showToast('¿Necesitás más de 5 profesionales? Envianos tu consulta y armamos un plan a tu medida.', 'info');
                    }
                }
                return;
            }

            let newVal = currentVal + change;
            if (newVal < 1) newVal = 1;
            if (newVal > 5) newVal = 5;
            window.numProfessionals[planKey] = newVal;

            if (document.getElementById('profCountDisplay_' + planKey)) {
                document.getElementById('profCountDisplay_' + planKey).textContent = window.numProfessionals[planKey];
            }
            window.renderPricing();
        };

        window.renderPricing = function () {
            const pData = window.pricingData || {};

            let rawB = parseFloat(pData.precio_basico) || 8889;
            let rawI = parseFloat(pData.precio_intermedio) || 11111;
            let rawPVal = parseFloat(pData.precio_premium);
            let rawP = (!isNaN(rawPVal) && rawPVal > 0 && Math.round(rawPVal) !== 16667) ? rawPVal : 35000;
            const premAlumnosIncl = parseInt(pData.alumnos_incluidos_premium, 10) || 100;
            const premAlumnoExtra = parseFloat(pData.precio_alumno_extra_premium) || 700;

            let discPct = (pData.descuento_porcentaje !== undefined && pData.descuento_porcentaje !== null)
                ? parseInt(pData.descuento_porcentaje)
                : 10;
            if (isNaN(discPct) || discPct < 0) discPct = 0;
            if (pData.descuento_hasta) {
                const exp = new Date(String(pData.descuento_hasta).replace(/-/g, '/'));
                if (!isNaN(exp.getTime()) && exp < new Date()) {
                    discPct = 0;
                }
            }

            const factor = (100 - discPct) / 100;

            const b = Math.round(rawB * factor);
            const i = Math.round(rawI * factor);
            const p = Math.round(rawP * factor);

            const getFinalPrice = (finalPriceForOne, rawBasePrice, count) => {
                if (count === 1) {
                    return {
                        final: finalPriceForOne,
                        oldPrice: rawBasePrice,
                        badgeText: discPct > 0 ? `-${discPct}% OFF` : '',
                        showOldPrice: discPct > 0
                    };
                } else {
                    let volumeDiscount = count * 5;
                    if (volumeDiscount > 50) volumeDiscount = 50;

                    let totalBeforeVol = finalPriceForOne * count;
                    let final = totalBeforeVol * (1 - volumeDiscount / 100);

                    return {
                        final: Math.round(final),
                        oldPrice: Math.round(totalBeforeVol),
                        badgeText: `-${volumeDiscount}% POR EQUIPO`,
                        showOldPrice: true
                    };
                }
            };

            const updateBox = (boxId, oldId, finalPriceOne, rawBaseOne, labelClass, perPersonId, planKey) => {
                const box = document.getElementById(boxId);
                const old = document.getElementById(oldId);
                const perPerson = document.getElementById(perPersonId);

                let count = window.numProfessionals[planKey];
                let info = getFinalPrice(finalPriceOne, rawBaseOne, count);

                if (box) box.innerHTML = `$${info.final.toLocaleString('es-AR', { maximumFractionDigits: 0 })}<span class="text-sm font-normal ${labelClass} ml-1">/mes</span>`;
                if (old) {
                    const container = old.parentElement;
                    if (info.showOldPrice) {
                        old.textContent = `$${info.oldPrice.toLocaleString('es-AR', { maximumFractionDigits: 0 })}`;
                        container.style.display = 'flex';
                        const badge = container.querySelector('span:last-child');
                        if (badge) badge.textContent = info.badgeText;
                    } else {
                        container.style.display = 'none';
                    }
                }

                // Mostrar precio por cabeza
                if (perPerson) {
                    if (count > 1) {
                        let pricePerPerson = info.final / count;
                        perPerson.innerHTML = `¡Queda en $${pricePerPerson.toLocaleString('es-AR', { maximumFractionDigits: 0 })} p/persona!<br><span class="text-xs font-normal text-slate-500 mt-1 block">Ya incluye ${discPct > 0 ? `${discPct}% OFF base + ` : ''}descuento por equipo (5% por prof.)</span>`;
                        perPerson.classList.remove('hidden');
                    } else {
                        perPerson.classList.add('hidden');
                    }
                }
            };

            updateBox('priceBasicBox', 'priceBasicOld', b, rawB, 'text-slate-500', 'perPersonBasic', 'basic');
            updateBox('priceInterBox', 'priceInterOld', i, rawI, 'text-white/80', 'perPersonInter', 'inter');

            // Plan Premium: precio base fijo ($35.000) + precio por alumno extra con descuento progresivo (20%, 30%, 40%, máx 50%)
            const premCalc = window.calcPremiumAlumnosPricing(window.numPremiumAlumnos, pData);

            const premBox = document.getElementById('pricePremBox');
            const premOld = document.getElementById('pricePremOld');
            const premPer = document.getElementById('perPersonPrem');
            const premAluDisp = document.getElementById('alumnosCountDisplay_prem');
            if (premAluDisp) premAluDisp.textContent = String(premCalc.totalAlu);
            if (premBox) {
                premBox.innerHTML = `$${premCalc.finalTotal.toLocaleString('es-AR', { maximumFractionDigits: 0 })}<span class="text-sm font-normal text-slate-500 ml-1">/mes</span>`;
            }
            if (premOld && premOld.parentElement) {
                const showOld = (premCalc.extraCount > 0 && premCalc.discPct > 0) || (premCalc.baseDiscPct > 0);
                if (showOld) {
                    premOld.textContent = `$${premCalc.oldTotal.toLocaleString('es-AR', { maximumFractionDigits: 0 })}`;
                    premOld.parentElement.style.display = 'flex';
                    const badge = premOld.parentElement.querySelector('span:last-child');
                    if (badge) {
                        badge.textContent = premCalc.extraCount > 0 && premCalc.discPct > 0
                            ? `-${premCalc.discPct}% OFF EN EXTRAS`
                            : `-${premCalc.baseDiscPct}% OFF`;
                    }
                } else {
                    premOld.parentElement.style.display = 'none';
                }
            }
            if (premPer) {
                premPer.classList.remove('hidden');
                if (premCalc.extraCount > 0) {
                    premPer.innerHTML = `Base $${Math.round(premCalc.base).toLocaleString('es-AR')} (${premCalc.incl} incl.) + ${premCalc.extraCount} extra × $${premCalc.unitFinal.toLocaleString('es-AR')} <span class="text-emerald-700 font-extrabold">(-${premCalc.discPct}% c/u)</span>`;
                } else {
                    premPer.innerHTML = `Incluye hasta ${premCalc.incl} alumnos en total del negocio`;
                }
            }

            // Actualizar opciones del select del modal si está presente
            const selectRegPlan = document.getElementById('regPlan');
            if (selectRegPlan && selectRegPlan.options && selectRegPlan.options.length >= 3) {
                selectRegPlan.options[0].textContent = `Plan Simple ($${b.toLocaleString('es-AR')} / mes)`;
                selectRegPlan.options[1].textContent = `Plan Profesional ($${i.toLocaleString('es-AR')} / mes)`;
                selectRegPlan.options[2].textContent = `Plan Premium ($${Math.round(premCalc.base).toLocaleString('es-AR')} / mes · Hasta ${premCalc.incl} alumnos)`;
            }

            // Actualizar insignias de notificaciones de WhatsApp dinámicamente según cantidad de profesionales
            const countInter = window.numProfessionals['inter'] || 1;
            const countPrem = window.numProfessionals['prem'] || 1;

            const extraInter = Math.max(0, countInter - 1);
            const extraPrem = Math.max(0, countPrem - 1);

            const wppInter = 50 + (extraInter * 10);
            const wppPrem = 100 + (extraPrem * 10);

            const badgeInter = document.getElementById('wppQuotaDisplay_inter');
            if (badgeInter) {
                badgeInter.textContent = `${wppInter} WPP/mes total negocio`;
            }

            const badgePrem = document.getElementById('wppQuotaDisplay_prem');
            if (badgePrem) {
                badgePrem.textContent = `${wppPrem} WPP/mes total negocio`;
            }

            // El Carrusel ("Visualizá tu éxito") debe mostrar SIEMPRE el precio BASE de 1 profesional con su descuento establecido
            const planKeys = ['basic', 'inter', 'prem'];
            const finalPrices = [b, i, p];
            const rawPrices = [rawB, rawI, rawP];

            for (let idx = 0; idx < 3; idx++) {
                let infoBase = getFinalPrice(finalPrices[idx], rawPrices[idx], 1);
                carouselData[idx].price = '$' + infoBase.final.toLocaleString('es-AR', { maximumFractionDigits: 0 });
                carouselData[idx].oldPrice = '$' + infoBase.oldPrice.toLocaleString('es-AR', { maximumFractionDigits: 0 });
                carouselData[idx].badgeText = infoBase.badgeText;
                carouselData[idx].showOldPrice = infoBase.showOldPrice;
            }

            const trialDays = (window.pricingData && window.pricingData.dias_prueba_defecto) ? window.pricingData.dias_prueba_defecto : 30;
            document.querySelectorAll('.trial-days-display').forEach(el => el.textContent = trialDays);

            setCarouselIndex(currentCarouselIndex);
        };

        // Renderizar de inmediato para evitar que el botón '+' no responda si el servidor tarda en contestar
        window.renderPricing();

        fetch('backend/obtener_precios.php').then(res => res.json()).then(pData => {
            if (pData && pData.success && pData.data) {
                window.pricingData = pData.data;
                window.globalPricesData = pData.data;
                window.renderPricing();
            }
        }).catch(() => setCarouselIndex(1));

        const prevBtn = document.getElementById('prevCarouselBtn');
        const nextBtn = document.getElementById('nextCarouselBtn');

        if (prevBtn) {
            prevBtn.addEventListener('click', () => {
                stopShowcaseTimer();
                renderShowcaseStep(currentShowcaseStep - 1, true);
                startShowcaseTimer();
            });
        }
        if (nextBtn) {
            nextBtn.addEventListener('click', () => {
                stopShowcaseTimer();
                renderShowcaseStep(currentShowcaseStep + 1, true);
                startShowcaseTimer();
            });
        }
    }
});

function openWebModal() {
    const modal = document.getElementById('webModal');
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden'; // Evita scroll de fondo
}

function closeWebModal() {
    const modal = document.getElementById('webModal');
    modal.classList.add('hidden');
    document.body.style.overflow = 'auto';
}

function showSuspendedAccountModal(message) {
    const isProf = (window.currentUserRole === 'profesional') ||
        (window.currentUserData && (window.currentUserData.rol === 'profesional' || window.currentUserData.rol_en_local === 'profesional'));

    const displayMsg = isProf ?
        'La cuenta del negocio se encuentra suspendida por falta de pago. Por favor, comunícate con el administrador o dueño del negocio para que realice el pago o abonado de la cuenta.' :
        (message || 'Tu cuenta está suspendida por falta de pago. Serás redirigido al panel de control para regularizar tu situación.');

    let modal = document.getElementById('suspendedAccountModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'suspendedAccountModal';
        modal.className = 'fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[999] flex items-center justify-center p-4 sm:p-6 transition-all duration-300';
        modal.innerHTML = `
            <div class="bg-white rounded-3xl shadow-2xl border border-red-100 max-w-md w-full p-6 sm:p-8 text-center animate-modal-pop">
                <div class="w-16 h-16 rounded-2xl bg-red-50 text-red-500 border border-red-100 flex items-center justify-center mx-auto mb-4 shadow-xs">
                    <span class="material-symbols-outlined text-3xl">block</span>
                </div>
                <h3 class="text-xl font-extrabold text-slate-800 mb-2">Cuenta Suspendida</h3>
                <p id="suspendedAccountModalMsg" class="text-sm text-slate-600 font-medium mb-6">${displayMsg}</p>
                <button onclick="window.location.href='dashboard.html'" class="w-full bg-red-600 hover:bg-red-700 text-white font-extrabold py-3.5 px-6 rounded-2xl transition-all shadow-lg shadow-red-500/20 active:scale-95">
                    Ir al Panel de Control
                </button>
            </div>
        `;
        document.body.appendChild(modal);
    } else {
        const msgEl = document.getElementById('suspendedAccountModalMsg') || modal.querySelector('p');
        if (msgEl) msgEl.textContent = displayMsg;
        modal.classList.remove('hidden');
    }
}

function isAccountSuspended(dbStatus, lastPaymentStr, fechaAltaStr) {
    // Si es cuenta Demo o está en sesión demo, NUNCA está suspendida
    const isDemo = (window.currentUserData && window.currentUserData.email && window.currentUserData.email.includes('demo')) ||
        (window.currentBusinessData && (window.currentBusinessData.ruta === 'demo' || (window.currentBusinessData.ruta && window.currentBusinessData.ruta.indexOf('demo') === 0) || window.currentBusinessData.is_demo)) ||
        (sessionStorage.getItem('is_demo_user') === 'true') ||
        (sessionStorage.getItem('agendatina_demo_alert') === 'true');
    if (isDemo) return false;

    // La cuenta se considera suspendida únicamente si la base de datos la marcó explícitamente como 'suspendido'
    // Durante los 10 días de gracia/tolerancia, la cuenta sigue operando normalmente.
    return (dbStatus === 'suspendido');
}

function applyWebCustomization() {
    const slug = (typeof negocioSlug !== 'undefined' && negocioSlug) ? negocioSlug : ((window.currentWebData && window.currentWebData.ruta) ? window.currentWebData.ruta : '');
    const customUrl = slug ? ('backend/guardar_web.php?n=' + encodeURIComponent(slug)) : 'backend/guardar_web.php';
    fetch(customUrl)
        .then(res => res.json())
        .then(data => {
            if (data && !data.error) {

                // Validar suspensión automática por fechas o manual
                if (isAccountSuspended(data.estado_pago, data.ultimo_pago, data.fecha_alta)) {
                    const path = window.location.pathname;
                    const isDashboard = path.includes('dashboard');

                    if (!isDashboard) {
                        const isAdminPage = path.includes('agenda') ||
                            path.includes('mi-web') ||
                            ((path.includes('calendarioMensual') || path.includes('calendarioSemanal')) && (!negocioSlug || negocioSlug === ''));

                        if (isAdminPage) {
                            showSuspendedAccountModal('Tu cuenta está suspendida por falta de pago. Serás redirigido al panel de control para regularizar tu situación.');
                            setTimeout(() => {
                                window.location.href = 'dashboard.html';
                            }, 2500);
                            return;
                        } else {
                            document.body.innerHTML = '<div style="display:flex; justify-content:center; align-items:center; height:100vh; background:#fff; color:#333; font-family:sans-serif; font-size:24px; font-weight:bold; margin:0;">Error</div>';
                            return;
                        }
                    }
                }

                window.businessWebConfig = data;
                if (data.hora_apertura || data.hora_cierre) {
                    generateTimeSlots(data.hora_apertura || '09:00', data.hora_cierre || '18:00', data.intervalo_turnos || 30);
                    if (cal_selectedDate) {
                        if (isAdmin && !isPreviewMode) {
                            renderAdminDayView(toYYYYMMDD(cal_selectedDate));
                        } else {
                            cal_renderTimeSlots();
                        }
                    }
                }
                if (typeof cal_renderCalendar === 'function') cal_renderCalendar(); // Recargar si es necesario

                if (data.titulo) {
                    document.title = `${data.titulo} | Reservar Turno`;

                    const navBusinessNameText = document.getElementById('navBusinessNameText');
                    if (navBusinessNameText && data.titulo) {
                        navBusinessNameText.textContent = data.titulo;
                    }

                    const navLinks = document.querySelectorAll('a[href="index.html"], a[href="/"], a[href="#"]');
                    navLinks.forEach(link => {
                        if (negocioSlug && (link.closest('nav') || link.closest('header'))) {
                            if (window.location.search.includes('n=')) {
                                link.href = 'web.html?n=' + negocioSlug;
                            } else {
                                link.href = `/${negocioSlug}`;
                            }
                        }
                    });
                }

                // --- INYECCIÓN PARA WEB.HTML (PÁGINA PÚBLICA) ---
                if (data.texto_local && document.getElementById('publicTextoLocal')) {
                    document.getElementById('publicTextoLocal').textContent = data.texto_local;
                    const section = document.getElementById('sectionTextoLocal');
                    if (section) section.classList.remove('hidden');
                }

                if (data.ubicacion_maps && document.getElementById('publicUbicacionMaps')) {
                    const mapsContainer = document.getElementById('publicUbicacionMaps');
                    if (data.ubicacion_maps.includes('<iframe')) {
                        mapsContainer.innerHTML = data.ubicacion_maps;
                    } else {
                        mapsContainer.innerHTML = `<a href="${data.ubicacion_maps}" target="_blank" class="text-primary hover:underline flex items-center gap-2 justify-center p-4 bg-slate-50 rounded-xl font-bold"><span class="material-symbols-outlined">map</span> Abrir en Google Maps</a>`;
                    }
                    const section = document.getElementById('sectionUbicacionMaps');
                    if (section) section.classList.remove('hidden');
                }

                if (data.cursos_html && document.getElementById('publicCursos')) {
                    document.getElementById('publicCursos').innerHTML = data.cursos_html;
                    const section = document.getElementById('sectionCursos');
                    if (section) section.classList.remove('hidden');
                }

                if (data.cursos_json && document.getElementById('publicCursosList')) {
                    try {
                        const cursos = JSON.parse(data.cursos_json);
                        const container = document.getElementById('publicCursosList');
                        container.innerHTML = '';
                        if (cursos.length > 0) {
                            cursos.forEach(c => {
                                const img = c.foto ? `<img src="${c.foto}" alt="${c.nombre}" class="w-full h-48 object-cover rounded-2xl mb-4 shadow-sm">` : '';
                                container.innerHTML += `
                                    <div class="bg-white rounded-3xl p-6 text-left border border-slate-100 shadow-sm hover:shadow-xl transition-all hover:-translate-y-1">
                                        ${img}
                                        <h3 class="text-xl font-bold text-slate-800">${c.nombre}</h3>
                                        ${c.descripcion ? `<p class="text-sm text-slate-500 mt-3 leading-relaxed">${c.descripcion}</p>` : ''}
                                    </div>
                                `;
                            });
                            const section = document.getElementById('sectionCursos');
                            if (section) section.classList.remove('hidden');
                        }
                    } catch (e) { console.error("Error parseando cursos:", e); }
                }

                let allProfsScript = [];
                if (data.profesionales_json) {
                    try {
                        const parsed = JSON.parse(data.profesionales_json);
                        if (Array.isArray(parsed)) allProfsScript = parsed;
                    } catch (e) { }
                }
                if (typeof servicesData !== 'undefined' && Array.isArray(servicesData) && servicesData.length > 0) {
                    servicesData.forEach(s => {
                        if (s.profesional && s.profesional.trim() !== '' && s.profesional !== 'Cualquiera (Sin preferencia)') {
                            const profName = s.profesional.trim();
                            const exists = allProfsScript.some(p => p.nombre && p.nombre.toLowerCase() === profName.toLowerCase());
                            if (!exists) {
                                allProfsScript.push({
                                    nombre: profName,
                                    descripcion: 'Especialista del equipo',
                                    foto: s.foto_profesional || ''
                                });
                            }
                        }
                    });
                }
                if (allProfsScript.length > 0 && document.getElementById('publicProfesionalesList')) {
                    const container = document.getElementById('publicProfesionalesList');
                    container.innerHTML = '';
                    allProfsScript.forEach(p => {
                        const img = p.foto ? `<img src="${p.foto}" alt="${p.nombre}" class="w-32 h-32 rounded-full object-cover mx-auto mb-4 border-4 border-slate-100 shadow-md">` : `<div class="w-32 h-32 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto mb-4 border-4 border-slate-100 shadow-md"><span class="material-symbols-outlined text-5xl">person</span></div>`;
                        container.innerHTML += `
                            <div class="bg-white rounded-3xl p-6 text-center border border-slate-100 shadow-sm hover:shadow-xl transition-all hover:-translate-y-1">
                                ${img}
                                <h3 class="text-xl font-bold text-slate-800">${p.nombre}</h3>
                                <p class="text-sm text-slate-500 mt-3 leading-relaxed">${p.descripcion || 'Profesional'}</p>
                            </div>
                        `;
                    });
                    const section = document.getElementById('sectionProfesionales');
                    if (section) section.classList.remove('hidden');
                }
                // ------------------------------------------------

                if (data.alineacion_servicios) {
                    const alignVal = data.alineacion_servicios;
                    const flexAlign = alignVal === 'center' ? 'center' : (alignVal === 'right' ? 'flex-end' : 'flex-start');
                    let alignStyle = document.getElementById('agendatina-service-alignment');
                    if (!alignStyle) {
                        alignStyle = document.createElement('style');
                        alignStyle.id = 'agendatina-service-alignment';
                        document.head.appendChild(alignStyle);
                    }
                    alignStyle.innerHTML = `
                        .service-card, .card-servicio, div[id^="card-servicio-"] { text-align: ${alignVal} !important; }
                        .service-card .p-6, .card-servicio .p-6, .service-card .flex-col { align-items: ${flexAlign} !important; text-align: ${alignVal} !important; }
                        .service-card h3, .card-servicio h3 { text-align: ${alignVal} !important; width: 100% !important; }
                        .service-card .flex, .card-servicio .flex { justify-content: ${flexAlign} !important; width: 100% !important; }
                        .service-card p, .card-servicio p, .service-card .line-clamp-3 { text-align: ${alignVal} !important; width: 100% !important; }
                    `;
                }

                if (!document.getElementById('agendatinaFooter') && (!isAdmin || isPreviewMode)) {
                    const footer = document.createElement('footer');
                    footer.id = 'agendatinaFooter';
                    footer.className = 'text-center py-6 mt-8 w-full flex justify-center';
                    footer.innerHTML = '<a href="https://agendatina.site" target="_blank" class="inline-block hover:opacity-80 transition-opacity"><img src="public/logoletras.png" alt="Agendatina" class="h-14 w-auto opacity-80 hover:opacity-100 transition-all"></a>';

                    const main = document.querySelector('main') || document.body;
                    if (main === document.body) {
                        document.body.appendChild(footer);
                    } else {
                        main.parentElement.appendChild(footer);
                    }
                }
                if (data.logo && data.logo !== 'null' && data.logo !== 'undefined') {
                    const favicon = document.querySelector('link[rel="icon"]');
                    if (favicon) favicon.href = data.logo;

                    const navIconContainer = document.getElementById('navIconContainer');
                    const navLogoImg = document.getElementById('navLogoImg');
                    if (navIconContainer) navIconContainer.classList.add('hidden');
                    if (navLogoImg) { navLogoImg.src = data.logo; navLogoImg.classList.remove('hidden'); }

                    const navAvatar = document.getElementById('navAvatar');
                    if (navAvatar) {
                        navAvatar.innerHTML = `<img src="${data.logo}" class="w-full h-full object-cover" alt="Logo">`;
                        navAvatar.style.background = 'transparent';
                    }
                }
                if (data.color_secundario) {
                    const navBrandAccent = document.getElementById('navBrandAccent');
                    if (navBrandAccent) navBrandAccent.style.color = data.color_secundario;
                }
                if (data.color_primario || data.color_secundario || data.color_fondo) {
                    const pColor = data.color_primario || '#d11149';
                    const sColor = data.color_secundario || '#fc8712';

                    let hex = pColor.replace('#', '');
                    if (hex.length === 3) hex = hex.split('').map(x => x + x).join('');
                    let r = parseInt(hex.substr(0, 2), 16) || 0;
                    let g = parseInt(hex.substr(2, 2), 16) || 0;
                    let b = parseInt(hex.substr(4, 2), 16) || 0;
                    let yiq = ((r * 299) + (g * 587) + (b * 114)) / 1000;

                    let textColor = (yiq >= 128) ? '#1e293b' : '#ffffff';

                    // Eliminar la etiqueta de estilo anterior si existe (útil al guardar desde el panel admin)
                    const oldStyle = document.getElementById('dynamic-business-styles');
                    if (oldStyle) oldStyle.remove();

                    const style = document.createElement('style');
                    style.id = 'dynamic-business-styles';

                    let styleHTML = `
                        :root {
                            --color-primario: ${pColor};
                            --color-secundario: ${sColor};
                            --color-texto-contraste: ${textColor};
                        }
                        .bg-primary { background-color: var(--color-primario) !important; }
                        .text-primary { color: var(--color-primario) !important; }
                        .border-primary { border-color: var(--color-primario) !important; }
                        .ring-primary { --tw-ring-color: var(--color-primario) !important; }
                        
                        /* Forzar color en botones principales generales (Tailwind bg-blue-600) */
                        button[type="submit"], .bg-blue-600 { background-color: var(--color-primario) !important; color: var(--color-texto-contraste) !important; }
                        button[type="submit"]:hover, .hover\\:bg-blue-700:hover { background-color: var(--color-primario) !important; color: var(--color-texto-contraste) !important; filter: brightness(0.85); }
                        
                        /* Estilos para el calendario y horarios */
                        .calendar-day.selected { background-color: var(--color-primario) !important; color: var(--color-texto-contraste) !important; }
                        .time-slot.selected { background-color: var(--color-primario) !important; color: var(--color-texto-contraste) !important; border-color: var(--color-primario) !important; }
                        .text-primary-contrast { color: var(--color-texto-contraste) !important; }
                    `;
                    if (data.color_fondo) {
                        styleHTML += `body, .bg-slate-100 { background-color: ${data.color_fondo} !important; }`;
                    }
                    style.innerHTML = styleHTML;
                    document.head.appendChild(style);
                }

                if (data.metodos_pago) {
                    const metodos = data.metodos_pago.split(',').map(m => m.trim()).filter(m => m);
                    if (metodos.length > 0) {
                        ['bookingMetodoPago', 'weeklyMetodoPago'].forEach(id => {
                            const sel = document.getElementById(id);
                            if (sel) {
                                sel.innerHTML = '<option value="" disabled selected>Elige cómo abonarás</option>';
                                metodos.forEach(m => sel.innerHTML += `<option value="${m}">${m}</option>`);
                                if (sel.parentElement) sel.parentElement.classList.remove('hidden');
                                sel.required = true;
                            }
                        });
                    }
                }
            }
        })
        .catch(err => console.error('Error al cargar personalización:', err));
}                   // Eliminar la etiqueta de estilo anterior si existe (útil al guardar desde el panel admin)

window.verComprobanteModal = function (url) {
    let modal = document.getElementById('reusableReceiptModal');
    if (!modal) {
        const div = document.createElement('div');
        div.innerHTML = `
        <div id="reusableReceiptModal" class="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[9999] hidden items-center justify-center p-4 opacity-0 transition-opacity duration-300">
            <div id="reusableReceiptModalContent" class="bg-white rounded-3xl shadow-2xl max-w-2xl w-full p-6 transform scale-95 transition-transform duration-300 flex flex-col max-h-[90vh]">
                <div class="flex justify-between items-center mb-4">
                    <h2 class="text-xl font-bold text-slate-800 flex items-center gap-2"><span class="material-symbols-outlined text-purple-600">receipt_long</span> Comprobante Enviado</h2>
                    <button onclick="window.closeReusableReceiptModal()" class="text-slate-400 hover:text-red-500 bg-slate-100 hover:bg-red-50 rounded-full p-1.5 transition-colors"><span class="material-symbols-outlined">close</span></button>
                </div>
                <div class="flex-1 overflow-auto bg-slate-50 rounded-xl border border-slate-200 mb-4 flex items-center justify-center min-h-[300px]">
                    <img id="reusableReceiptImage" src="" class="max-w-full max-h-[70vh] object-contain hidden" alt="Comprobante">
                    <iframe id="reusableReceiptPdf" src="" class="w-full h-[70vh] hidden border-0"></iframe>
                </div>
                <div class="flex justify-end pt-2">
                    <button onclick="window.closeReusableReceiptModal()" class="px-5 py-2.5 font-bold text-white bg-slate-800 hover:bg-slate-700 rounded-xl shadow-lg transition-all">Cerrar</button>
                </div>
            </div>
        </div>`;
        document.body.appendChild(div.firstElementChild);
        modal = document.getElementById('reusableReceiptModal');
    }
    const content = document.getElementById('reusableReceiptModalContent');
    const img = document.getElementById('reusableReceiptImage');
    const pdf = document.getElementById('reusableReceiptPdf');

    img.classList.add('hidden');
    pdf.classList.add('hidden');

    if (url.toLowerCase().endsWith('.pdf')) {
        pdf.src = url.includes('/') ? url : `backend/uploads/comprobantes/${url}`;
        pdf.classList.remove('hidden');
    } else {
        img.src = url.includes('/') ? url : `backend/uploads/comprobantes/${url}`;
        img.classList.remove('hidden');
    }

    modal.classList.remove('hidden');
    modal.classList.add('flex');
    setTimeout(() => {
        modal.classList.remove('opacity-0');
        content.classList.remove('scale-95');
    }, 10);
};

window.closeReusableReceiptModal = function () {
    const modal = document.getElementById('reusableReceiptModal');
    if (!modal) return;
    const content = document.getElementById('reusableReceiptModalContent');
    modal.classList.add('opacity-0');
    content.classList.add('scale-95');
    setTimeout(() => {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
        document.getElementById('reusableReceiptPdf').src = '';
        document.getElementById('reusableReceiptImage').src = '';
    }, 300);
};

// Ocultar reportes de error y contacto para cuentas de demostración (Demo)
document.addEventListener('DOMContentLoaded', () => {
    const curPathInit = (window.location.pathname || '').toLowerCase();
    const isAuthScreen = curPathInit.includes('login.html') || curPathInit.includes('registro.html') || curPathInit.includes('reset_password.html');
    const isDashboardScreen = curPathInit.endsWith('dashboard.html') || curPathInit.endsWith('/dashboard');

    if (isAuthScreen) {
        return;
    }

    try {
        const cachedBizName = localStorage.getItem('cached_business_name');
        if (cachedBizName && cachedBizName !== 'Agendatina Studio' && cachedBizName !== 'Agendatina') {
            const navBizEl = document.getElementById('navBusinessNameText');
            if (navBizEl && (navBizEl.textContent === 'Cargando...' || navBizEl.textContent === 'Mi Negocio')) {
                navBizEl.textContent = cachedBizName;
            }
        } else if (cachedBizName) {
            localStorage.removeItem('cached_business_name');
        }
    } catch (e) { }

    const applyDemoButtonVisibility = (isDemo) => {
        const cardSupport = document.getElementById('cardSupport');

        if (cardSupport) cardSupport.style.display = isDemo ? 'none' : '';

        // Ocultar SOLAMENTE los botones específicos de reportar error en modo Demo, sin tocar contenedores ni el header
        document.querySelectorAll('#navReportBugBtn, #btnReportarErrorAgenda').forEach(btn => {
            if (isDemo) {
                btn.classList.add('hidden');
                btn.style.display = 'none';
            }
        });
    };

    if (!isDashboardScreen) {
        fetch('backend/perfil.php')
            .then(res => res.json())
            .then(data => {
                const isDemoUser = !!(data.success && data.business && (
                    data.business.is_demo === true || data.business.is_demo === 1 || data.business.is_demo === '1' ||
                    data.business.ruta === 'demo' || (data.user && data.user.email && data.user.email.includes('demo'))
                ));
                if (isDemoUser) {
                    sessionStorage.setItem('is_demo_user', 'true');
                    try { localStorage.removeItem('cached_business_name'); } catch (e) { }
                } else {
                    sessionStorage.removeItem('is_demo_user');
                    sessionStorage.removeItem('agendatina_demo_alert');
                }
                applyDemoButtonVisibility(isDemoUser);
            })
            .catch(() => {
                const isDemo = (sessionStorage.getItem('is_demo_user') === 'true' || sessionStorage.getItem('agendatina_demo_alert') === 'true');
                applyDemoButtonVisibility(isDemo);
            });

        checkAdminGlobalSession();
    }
});

function checkAdminGlobalSession(config = null) {
    // En páginas de Calendario (Mensual / Semanal), delegar el control del navbar exclusivamente a calendario.js
    const isCalendarView = !!(document.getElementById('mainCalendarWrapper') || document.getElementById('weeklyCalendarView') || document.getElementById('calBody') || window.location.pathname.toLowerCase().includes('calendario'));
    if (isCalendarView) {
        if (typeof window.syncCalendarNavbarMode === 'function') {
            window.syncCalendarNavbarMode(config);
        }
        return;
    }

    fetch('backend/perfil.php')
        .then(res => res.json())
        .then(data => {
            let isDemo = false;
            let isUserAdmin = false;

            if (data && data.success && data.business) {
                const isRealDemoBackend = !!(
                    data.business.is_demo === true || data.business.is_demo === 1 || data.business.is_demo === '1' ||
                    data.business.ruta === 'demo' ||
                    (data.user && data.user.email && data.user.email.includes('demo')) ||
                    (config && config.is_demo === true)
                );

                if (isRealDemoBackend) {
                    isDemo = true;
                    sessionStorage.setItem('is_demo_user', 'true');
                } else {
                    isDemo = false;
                    sessionStorage.removeItem('is_demo_user');
                    sessionStorage.removeItem('agendatina_demo_alert');
                }

                const loggedRuta = (data.business.ruta || '').toLowerCase().trim();
                const urlParams = new URLSearchParams(window.location.search);
                const ignorePathParts = ['backend', 'css', 'js', 'public', 'agendatina', 'pruebas', 'public_html', 'htdocs', 'calendario', 'web'];
                const pathSlug = window.location.pathname.split('/').filter(p => p && !p.includes('.html') && !p.includes('.php') && !ignorePathParts.includes(p.toLowerCase())).pop() || '';
                const negocioSlug = urlParams.get('n') || pathSlug;
                const currentRuta = (negocioSlug || (config ? config.ruta || config.subdominio : '') || '').toLowerCase().trim();

                const adminPages = ['dashboard', 'ajustes', 'estadisticas', 'servicios', 'equipo', 'mi-web', 'agenda', 'manual', 'consultas', 'perfil', 'pago', 'clientes', 'mi-cuenta'];
                const currentPath = window.location.pathname.toLowerCase();
                const isPublicPage = ((currentPath.endsWith('web.html') || currentPath.includes('/web.html')) && !currentPath.includes('mi-web')) || currentPath.includes('calendario');
                const isStrictAdminPage = adminPages.some(page => currentPath.includes(page));

                const effectiveIsDemo = isDemo && (!currentRuta || currentRuta.startsWith('demo'));

                if (effectiveIsDemo || (!isPublicPage && isStrictAdminPage) || (currentRuta && loggedRuta === currentRuta) || (config && config.id_negocio && data.business.id == config.id_negocio)) {
                    isUserAdmin = true;
                } else {
                    isUserAdmin = false;
                }

                // Guardia de acceso y ocultamiento de navegación global para perfil Profesional según permisos asignados
                if (data.user && (data.user.rol === 'profesional' || data.user.rol_en_local === 'profesional')) {
                    const perms = data.user.permisos || {};
                    const canAgenda = perms.ver_mi_agenda !== undefined
                        ? (parseInt(perms.ver_mi_agenda) === 1 || perms.ver_mi_agenda === true || parseInt(perms.ver_agenda_otros) === 1 || perms.ver_agenda_otros === true)
                        : (perms.agenda !== undefined ? (parseInt(perms.agenda) === 1 || perms.agenda === true) : true);
                    const canCalendario = perms.ver_mi_calendario !== undefined
                        ? (parseInt(perms.ver_mi_calendario) === 1 || perms.ver_mi_calendario === true || parseInt(perms.ver_calendario_otros) === 1 || perms.ver_calendario_otros === true)
                        : (perms.agenda !== undefined ? (parseInt(perms.agenda) === 1 || perms.agenda === true) : true);
                    const canClientes = (perms.ver_mis_clientes !== undefined && (parseInt(perms.ver_mis_clientes) === 1 || perms.ver_mis_clientes === true)) ||
                        (perms.ver_clientes_todos !== undefined && (parseInt(perms.ver_clientes_todos) === 1 || perms.ver_clientes_todos === true)) ||
                        (perms.clientes !== undefined && (parseInt(perms.clientes) === 1 || perms.clientes === true));
                    const canEstadisticas = (perms.ver_mis_estadisticas !== undefined && (parseInt(perms.ver_mis_estadisticas) === 1 || perms.ver_mis_estadisticas === true)) ||
                        (perms.ver_estadisticas_otros !== undefined && (parseInt(perms.ver_estadisticas_otros) === 1 || perms.ver_estadisticas_otros === true)) ||
                        (perms.estadisticas !== undefined && (parseInt(perms.estadisticas) === 1 || perms.estadisticas === true));
                    const canWeb = perms.web !== undefined ? (parseInt(perms.web) === 1 || perms.web === true) : false;
                    const canServicios = perms.servicios !== undefined ? (parseInt(perms.servicios) === 1 || perms.servicios === true) : true;
                    const canEquipo = perms.equipo !== undefined ? (parseInt(perms.equipo) === 1 || perms.equipo === true) : false;

                    const hideLinks = (href) => {
                        document.querySelectorAll(`a[href="${href}"], a[href^="${href}?"]`).forEach(el => {
                            el.classList.add('hidden');
                            el.style.setProperty('display', 'none', 'important');
                        });
                    };

                    if (!canAgenda) hideLinks('agenda.html');
                    if (!canCalendario) {
                        hideLinks('calendarioMensual.html');
                        hideLinks('calendarioSemanal.html');
                    }
                    if (!canClientes) hideLinks('clientes.html');
                    if (!canEstadisticas) hideLinks('estadisticas.html');
                    if (!canWeb) hideLinks('mi-web.html');
                    if (!canServicios) hideLinks('servicios.html');
                    if (!canEquipo) hideLinks('equipo.html');

                    const curFile = (window.location.pathname.split('/').pop() || '').toLowerCase();
                    let blocked = false;
                    let blockedMsg = '';

                    if (curFile.includes('ajustes') && !canAgenda && !canCalendario) {
                        blocked = true;
                        blockedMsg = 'No tienes permiso para configurar horarios de agenda.';
                    } else if (curFile.includes('mi-web') && !canWeb) {
                        blocked = true;
                        blockedMsg = 'No tienes permiso para editar la página web.';
                    } else if (curFile.includes('servicios') && !canServicios) {
                        blocked = true;
                        blockedMsg = 'No tienes permiso para gestionar los servicios.';
                    } else if (curFile.includes('equipo') && !canEquipo) {
                        blocked = true;
                        blockedMsg = 'No tienes permiso para gestionar el equipo.';
                    } else if (curFile.includes('estadisticas') && !canEstadisticas) {
                        blocked = true;
                        blockedMsg = 'No tienes permiso para ver las estadísticas.';
                    } else if (curFile.includes('agenda') && !canAgenda) {
                        blocked = true;
                        blockedMsg = 'No tienes permiso para acceder a la agenda virtual.';
                    } else if ((curFile.includes('calendariomensual') || curFile.includes('calendariosemanal')) && !canCalendario) {
                        blocked = true;
                        blockedMsg = 'No tienes permiso para acceder al calendario.';
                    } else if (curFile.includes('clientes') && !canClientes) {
                        blocked = true;
                        blockedMsg = 'No tienes permiso para acceder al listado de alumnos o clientes.';
                    }

                    if (blocked) {
                        console.warn('⛔ [Agendatina Permisos] Acceso restringido para profesional a:', curFile);
                        sessionStorage.setItem('agendatina_perm_notice', blockedMsg);
                        window.location.href = 'dashboard.html';
                        return;
                    }
                }

                // Actualizar nombre del negocio e imagen del logo en el Header SOLAMENTE si es admin del negocio actual
                const bizNameText = document.getElementById('navBusinessNameText');
                const bizLogoImg = document.getElementById('navBusinessLogoImg');
                const bizIcon = document.getElementById('navBusinessIcon');

                if (bizNameText && (isUserAdmin || !isPublicPage)) {
                    bizNameText.textContent = data.business.nombre_fantasia || (isDemo ? 'Agendatina' : 'Mi Negocio');
                }
                if (bizLogoImg && (isUserAdmin || !isPublicPage) && (data.business.logo || data.business.url_logo)) {
                    const logoUrl = data.business.logo || data.business.url_logo;
                    if (logoUrl && logoUrl !== 'null' && logoUrl !== 'undefined' && logoUrl.trim() !== '') {
                        bizLogoImg.src = logoUrl;
                        bizLogoImg.classList.remove('hidden');
                        if (bizIcon) bizIcon.classList.add('hidden');
                    }
                }
            }

            // 1. Badge del Dashboard (solo si es demo)
            const demoBadge = document.getElementById('demoBadge');
            if (demoBadge) {
                if (isDemo) {
                    demoBadge.classList.remove('hidden');
                    demoBadge.style.display = 'inline-flex';
                } else {
                    demoBadge.classList.add('hidden');
                    demoBadge.style.display = 'none';
                }
            }

            // 2. Menú de perfil y badge de sesión en el Header
            const adminMenu = document.getElementById('adminProfileMenu');
            const sessionBadge = document.getElementById('adminSessionBadge');
            const sessionBadgeText = document.getElementById('adminSessionBadgeText');
            const btnVolverPanel = document.getElementById('btnVolverPanel');
            const navLogoutBtn = document.getElementById('navLogoutBtn');
            const brand = document.getElementById('navAgendatinaBrand');
            const sep = document.getElementById('navBrandSeparator');
            const bizSep = document.getElementById('navBizSeparator');
            const currentPath = window.location.pathname.toLowerCase();
            const isPublicPage = ((currentPath.endsWith('web.html') || currentPath.includes('/web.html')) && !currentPath.includes('mi-web')) || currentPath.includes('calendario');

            if (isUserAdmin) {
                if (brand) { brand.classList.remove('hidden'); brand.style.display = 'inline-flex'; }
                if (sep) { sep.classList.remove('hidden'); sep.style.display = 'inline'; }
                if (bizSep) { bizSep.classList.remove('hidden'); bizSep.style.display = 'inline'; }
                if (adminMenu) {
                    adminMenu.classList.remove('hidden');
                    adminMenu.style.display = 'flex';
                }
                if (sessionBadge) {
                    if (isDemo) {
                        sessionBadge.classList.remove('hidden');
                        sessionBadge.style.display = 'flex';
                        const dot = sessionBadge.querySelector('span:first-child');
                        if (dot) dot.className = 'w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse';
                        if (sessionBadgeText) {
                            sessionBadgeText.textContent = 'Modo Demo';
                            sessionBadgeText.className = 'text-[11px] font-extrabold text-amber-600 dark:text-amber-400 uppercase tracking-wider hidden md:inline';
                        }
                    } else {
                        sessionBadge.classList.add('hidden');
                        sessionBadge.style.display = 'none';
                    }
                }
                if (btnVolverPanel) {
                    btnVolverPanel.classList.remove('hidden');
                    btnVolverPanel.style.display = 'inline-flex';

                    const urlParams = new URLSearchParams(window.location.search);
                    const isExplicitMiWeb = urlParams.get('from') === 'mi-web' ||
                        urlParams.get('from') === 'editor' ||
                        (document.referrer && document.referrer.includes('mi-web.html'));

                    if (isExplicitMiWeb) {
                        btnVolverPanel.href = 'mi-web.html';
                        btnVolverPanel.title = 'Volver al Editor Web';
                        const textSpan = btnVolverPanel.querySelector('.hidden.sm\\:inline') || btnVolverPanel.querySelector('#btnVolverText');
                        if (textSpan) textSpan.textContent = 'Volver';
                    } else {
                        btnVolverPanel.href = 'dashboard.html';
                        btnVolverPanel.title = 'Volver al Panel';
                        const textSpan = btnVolverPanel.querySelector('.hidden.sm\\:inline') || btnVolverPanel.querySelector('#btnVolverText');
                        if (textSpan) textSpan.textContent = 'Volver al panel';
                        try { sessionStorage.removeItem('agendatina_nav_from'); } catch (e) { }
                    }
                }
                if (navLogoutBtn) {
                    navLogoutBtn.classList.remove('hidden');
                    navLogoutBtn.style.display = 'inline-flex';
                }
            } else {
                // Usuario es cliente / visitante sin sesión de admin en este local: OCULTAR TODOS LOS BOTONES DE ADMIN
                if (brand && isPublicPage) { brand.classList.add('hidden'); brand.style.display = 'none'; }
                if (sep && isPublicPage) { sep.classList.add('hidden'); sep.style.display = 'none'; }
                if (bizSep && isPublicPage) { bizSep.classList.add('hidden'); bizSep.style.display = 'none'; }
                if (adminMenu) { adminMenu.classList.add('hidden'); adminMenu.style.display = 'none'; }
                if (sessionBadge) { sessionBadge.classList.add('hidden'); sessionBadge.style.display = 'none'; }
                if (btnVolverPanel) {
                    if (window.isPublicAgendatinaOfficialPage && window.isPublicAgendatinaOfficialPage()) {
                        btnVolverPanel.classList.remove('hidden');
                        btnVolverPanel.style.display = 'inline-flex';
                        btnVolverPanel.href = 'login.html';
                        btnVolverPanel.title = 'Iniciar Sesión';
                        const textSpan = btnVolverPanel.querySelector('.hidden.sm\\:inline') || btnVolverPanel.querySelector('#btnVolverText');
                        if (textSpan) textSpan.textContent = 'Iniciar Sesión';
                    } else {
                        btnVolverPanel.classList.add('hidden'); btnVolverPanel.style.display = 'none';
                    }
                }
                if (navLogoutBtn) { navLogoutBtn.classList.add('hidden'); navLogoutBtn.style.display = 'none'; }
            }

            // 3. Botón de Reportar Bug: SOLAMENTE visible para Administradores de Cuentas Reales (no demo, no clientes)
            document.querySelectorAll('#navReportBugBtn, #btnReportarErrorAgenda').forEach(btn => {
                if (isUserAdmin && !isDemo) {
                    btn.classList.remove('hidden');
                    btn.style.display = 'inline-flex';
                } else {
                    btn.classList.add('hidden');
                    btn.style.display = 'none';
                }
            });
        })
        .catch(() => {
            // En caso de error de red o sin sesión, asegurar que la vista cliente esté limpia de botones admin
            document.querySelectorAll('#navReportBugBtn, #btnReportarErrorAgenda, #navLogoutBtn, #adminSessionBadge, #adminProfileMenu').forEach(el => {
                if (el) { el.classList.add('hidden'); el.style.display = 'none'; }
            });
            const btnVolverPanel = document.getElementById('btnVolverPanel');
            if (btnVolverPanel && window.isPublicAgendatinaOfficialPage && window.isPublicAgendatinaOfficialPage()) {
                btnVolverPanel.classList.remove('hidden');
                btnVolverPanel.style.display = 'inline-flex';
                btnVolverPanel.href = 'login.html';
                btnVolverPanel.title = 'Iniciar Sesión';
                const textSpan = btnVolverPanel.querySelector('.hidden.sm\\:inline') || btnVolverPanel.querySelector('#btnVolverText');
                if (textSpan) textSpan.textContent = 'Iniciar Sesión';
            }
        });
}

window.isPublicAgendatinaOfficialPage = function () {
    const path = window.location.pathname.toLowerCase();
    // Excepción explícita: Si estamos en la página web del negocio (mi-web.html o landing pública del negocio), NO es página oficial del SaaS
    if (path.includes('mi-web') || window.location.search.includes('ruta=')) {
        return false;
    }
    // Páginas institucionales públicas oficiales de la plataforma Agendatina
    const officialPages = [
        'index.html',
        'login.html',
        'registro.html',
        'terminos.html',
        'manual.html',
        'consultas.html',
        '/modelos/',
        '/admin/'
    ];

    // Si la ruta es la raíz del dominio, subcarpeta de despliegue (/pruebas/, /agendatina/) o landing oficial marcada por DOM
    if (
        path === '/' ||
        path === '/pruebas' ||
        path === '/pruebas/' ||
        path.endsWith('/pruebas/') ||
        path.endsWith('/agendatina/') ||
        path.endsWith('/agendatina/index.html') ||
        (document.body && document.body.dataset && document.body.dataset.agendatinaOfficial === '1') ||
        Boolean(document.getElementById('carouselActionBtn'))
    ) {
        return true;
    }

    return officialPages.some(page => path.includes(page));
};

window.getContrastColor = function (hexColor, lightFallback = '#ffffff', darkFallback = '#1e293b') {
    if (!hexColor || typeof hexColor !== 'string') return darkFallback;
    let cleanHex = hexColor.replace('#', '').trim();
    if (cleanHex.length === 3) {
        cleanHex = cleanHex.split('').map(c => c + c).join('');
    }
    if (cleanHex.length !== 6) return darkFallback;
    const r = parseInt(cleanHex.substr(0, 2), 16);
    const g = parseInt(cleanHex.substr(2, 2), 16);
    const b = parseInt(cleanHex.substr(4, 2), 16);
    if (isNaN(r) || isNaN(g) || isNaN(b)) return darkFallback;
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b);
    return luminance < 140 ? lightFallback : darkFallback;
};

window.isPublicBusinessWebPage = function () {
    const p = (window.location.pathname || '').toLowerCase();
    if (p.includes('mi-web')) return false;
    if (p.endsWith('web.html') || p.includes('/web.html')) return true;
    if (document.getElementById('heroBackground') || document.getElementById('servicesCarouselWrapper') || document.getElementById('publicUbicacionMaps')) return true;
    return false;
};

window.isPublicBusinessCalendarPage = function () {
    const p = (window.location.pathname || '').toLowerCase();
    const isCal = p.includes('calendario') || Boolean(document.getElementById('mainCalendarWrapper')) || Boolean(document.getElementById('adminWeeklyGrid'));
    if (!isCal) return false;
    const sp = new URLSearchParams(window.location.search);
    return Boolean(sp.get('n')) || Boolean(window.NEGOCIO_SLUG) || /^\/[^/]+\/calendario/i.test(window.location.pathname || '');
};

window.applyUserCustomColors = function (pColor, sColor, extraColors, bgColor) {
    let style = document.getElementById('agendatina-user-custom-colors');

    // Si estamos en una página oficial institucional de Agendatina o en la web pública de un negocio (web.html o URL amigable /mi-negocio),
    // NO debemos inyectar estilos de sesión de administrador para evitar mezclar temas entre negocios.
    if ((window.isPublicAgendatinaOfficialPage && window.isPublicAgendatinaOfficialPage()) || window.isPublicBusinessWebPage()) {
        if (style) style.remove();
        return;
    }

    const isPublicCal = window.isPublicBusinessCalendarPage();

    if (!pColor) pColor = isPublicCal ? '#D11149' : (localStorage.getItem('user_color_primario') || '#D11149');
    if (!sColor) sColor = isPublicCal ? '#FC8712' : (localStorage.getItem('user_color_secundario') || '#FC8712');

    // Resolver extraColors sin arrastrar configuraciones residuales de otras cuentas
    if (extraColors === undefined || extraColors === null) {
        const cachedExtra = isPublicCal ? null : localStorage.getItem('user_colores_extra_json');
        if (cachedExtra) {
            try { extraColors = JSON.parse(cachedExtra); } catch (e) { extraColors = {}; }
        } else {
            extraColors = {};
        }
    } else if (typeof extraColors === 'string') {
        try { extraColors = JSON.parse(extraColors); } catch (e) { extraColors = {}; }
    }
    extraColors = (extraColors && typeof extraColors === 'object') ? extraColors : {};

    const rawBg = String(bgColor || extraColors.color_fondo || (isPublicCal ? '' : (localStorage.getItem('user_color_fondo') || ''))).trim();
    const finalBg = (rawBg && !['#fff', '#ffffff', 'white'].includes(rawBg.toLowerCase())) ? rawBg : '';
    if (!isPublicCal) {
        if (finalBg) localStorage.setItem('user_color_fondo', finalBg);
        else localStorage.removeItem('user_color_fondo');

        localStorage.setItem('user_color_primario', pColor);
        localStorage.setItem('user_color_secundario', sColor);
        localStorage.setItem('user_colores_extra_json', JSON.stringify(extraColors));
    }

    if (!style) {
        style = document.createElement('style');
        style.id = 'agendatina-user-custom-colors';
        document.head.appendChild(style);
    }

    let extraCss = '';
    const btnColor = (extraColors && extraColors.color_botones) ? extraColors.color_botones : pColor;
    const btnTextColor = window.getContrastColor(btnColor, '#ffffff', '#1e293b');
    const isBgDark = finalBg ? (window.getContrastColor(finalBg, '#ffffff', '#1e293b') === '#ffffff') : false;
    const headerTextColor = extraColors.color_header ? window.getContrastColor(extraColors.color_header, '#ffffff', '#1e293b') : null;
    const cardTextColor = extraColors.color_cards ? window.getContrastColor(extraColors.color_cards, '#ffffff', '#1e293b') : null;

    if (extraColors.color_terciario) {
        extraCss += `
            .bg-tertiary { background-color: ${extraColors.color_terciario} !important; }
            .text-tertiary { color: ${extraColors.color_terciario} !important; }
            .border-tertiary { border-color: ${extraColors.color_terciario} !important; }
        `;
    }
    if (extraColors.color_header) {
        extraCss += `
            header:not(#adminHeader):not(#mainNav), nav:not(#adminHeader):not(#mainNav) { 
                background-color: ${extraColors.color_header} !important; 
                color: ${headerTextColor} !important; 
            }
            header:not(#adminHeader):not(#mainNav) h1,
            header:not(#adminHeader):not(#mainNav) h2,
            header:not(#adminHeader):not(#mainNav) p,
            header:not(#adminHeader):not(#mainNav) span:not([class*="bg-"]) {
                color: ${headerTextColor} !important;
            }
        `;
    }
    if (extraColors.color_texto_titulos) {
        extraCss += `
            main h1, main h2, main h3, main h4 { color: ${extraColors.color_texto_titulos} !important; }
        `;
    }
    if (extraColors.color_botones) {
        extraCss += `
            .btn-cta, button.bg-primary, a.bg-primary, #btnVolverPanel, .signature-glow, .btn-modal-confirm, #btnModalConfirm, #modalConfirmBtn, #btnConfirmAction, #btnCustomConfirm, #btnSaveCalendarConfig, #btnProfileSubmit, #btnTeamSubmit, #btnReportSubmit, #btnSubmitVerify, #btnAcceptConfirm { background-color: ${extraColors.color_botones} !important; border-color: ${extraColors.color_botones} !important; color: ${btnTextColor} !important; }
            .btn-cta *, button.bg-primary *, a.bg-primary * { color: ${btnTextColor} !important; }
        `;
    }
    if (extraColors.color_cards) {
        extraCss += `
            .card-custom { background-color: ${extraColors.color_cards} !important; color: ${cardTextColor} !important; }
        `;
    }
    if (extraColors.color_hover) {
        extraCss += `
            .hover\\:bg-primary\\/90:hover { background-color: ${extraColors.color_hover} !important; }
        `;
    }
    if (extraColors.color_texto) {
        extraCss += `
            body, p, label, .text-slate-800, .text-slate-700, .text-slate-600 { color: ${extraColors.color_texto} !important; }
        `;
    } else if (isBgDark) {
        extraCss += `
            body, .text-slate-800, .text-slate-700, .text-slate-900 { color: #f8fafc !important; }
            .text-slate-500, .text-slate-400 { color: #cbd5e1 !important; }
            .border-slate-200, .border-slate-100 { border-color: rgba(255, 255, 255, 0.15) !important; }
        `;
    } else {
        extraCss += `
            body:not(.dark) p.text-slate-400,
            body:not(.dark) span.text-slate-400,
            body:not(.dark) .text-slate-400 {
                color: #334155 !important;
            }
            body:not(.dark) p.text-slate-500,
            body:not(.dark) span.text-slate-500,
            body:not(.dark) .text-slate-500 {
                color: #1e293b !important;
            }
        `;
    }

    style.innerHTML = `
        :root {
            --color-primario: ${pColor};
            --color-secundario: ${sColor};
            --primary: ${pColor};
            --secondary: ${sColor};
            --color-terciario: ${extraColors.color_terciario || '#8b5cf6'};
            --color-botones: ${btnColor};
        }

        /* 1. Fondo del Body de la página completa (Color secundario sutil visible por defecto) */
        html, body {
            min-height: 100vh !important;
            background-color: ${finalBg ? finalBg : `color-mix(in srgb, ${sColor} 16%, #ffffff)`} !important;
            background-image: ${finalBg ? 'none' : `radial-gradient(at 0% 0%, color-mix(in srgb, ${sColor} 18%, transparent) 0px, transparent 55%), radial-gradient(at 100% 100%, color-mix(in srgb, ${pColor} 8%, transparent) 0px, transparent 55%)`} !important;
            background-attachment: fixed !important;
        }

        main {
            background-color: transparent !important;
            background-image: none !important;
        }

        /* 1.b. Fondo Degradé dinámico de colores de marca para Dashboard y Calendario */
        body.calendar-degrade-active, body[data-degrade="1"], html.calendar-degrade-active, html[data-degrade="1"] {
            min-height: 100vh !important;
            background-color: transparent !important;
            background-image: linear-gradient(135deg, color-mix(in srgb, ${pColor} 40%, #ffffff) 0%, color-mix(in srgb, ${pColor} 18%, color-mix(in srgb, ${sColor} 18%, #ffffff)) 50%, color-mix(in srgb, ${sColor} 40%, #ffffff) 100%) !important;
            background-attachment: fixed !important;
            background-size: cover !important;
        }

        /* 1.d. Calendario: Navbar, Footer y Contenedores con acento del Color Secundario */
        body#calBody:not([data-degrade="1"]):not(.calendar-degrade-active) {
            background-color: ${finalBg ? finalBg : `color-mix(in srgb, ${sColor} 11%, #ffffff)`} !important;
        }
        body#calBody header:not(#adminHeader):not(#mainNav) {
            background-color: color-mix(in srgb, ${sColor} 13%, #ffffff) !important;
            border-bottom-color: color-mix(in srgb, ${sColor} 35%, #e2e8f0) !important;
        }
        body#calBody header > div:first-child {
            background: linear-gradient(90deg, ${pColor} 0%, ${sColor} 100%) !important;
        }
        body#calBody #agendatinaFooter {
            background-color: color-mix(in srgb, ${sColor} 12%, #ffffff) !important;
            border-top-color: color-mix(in srgb, ${sColor} 35%, #e2e8f0) !important;
        }
        body#calBody #calMonthlyBox,
        body#calBody #dayDetailsContainer,
        body#calBody #weeklyCalendarView > div,
        body#calBody #weeklyBookingPanel {
            border-color: color-mix(in srgb, ${sColor} 35%, #e2e8f0) !important;
            box-shadow: 0 12px 28px -8px color-mix(in srgb, ${sColor} 18%, transparent) !important;
        }
        body#calBody #navVerWebBtn {
            background-color: color-mix(in srgb, ${sColor} 14%, #ffffff) !important;
            border-color: color-mix(in srgb, ${sColor} 40%, #e2e8f0) !important;
            color: ${sColor} !important;
        }
        body#calBody #navVerWebBtn:hover {
            background-color: color-mix(in srgb, ${sColor} 24%, #ffffff) !important;
        }
        body#calBody #calendarWeekdaysHeader > div,
        body#calBody #calLeftCol .grid-cols-7 > div {
            color: ${sColor} !important;
        }

        /* 1.f. Dashboard del Cliente: Cards de Módulos con Color Primario (manteniendo colores propios de los íconos) */
        .dash-card {
            background-color: color-mix(in srgb, ${pColor} 7%, #ffffff) !important;
            border-color: color-mix(in srgb, ${pColor} 28%, #e2e8f0) !important;
        }
        .dash-card:hover {
            background-color: color-mix(in srgb, ${pColor} 11%, #ffffff) !important;
            border-color: ${pColor} !important;
            box-shadow: 0 10px 26px -6px color-mix(in srgb, ${pColor} 25%, transparent) !important;
        }
        .dash-card .card-accent {
            background-color: ${pColor} !important;
        }
        .dash-card span.text-sm.font-bold,
        .dash-card span.text-\\[11px\\].font-bold {
            color: ${pColor} !important;
        }

        /* 1.c. Barra desplazadora destacada con Color Secundario */
        html::-webkit-scrollbar,
        body::-webkit-scrollbar,
        ::-webkit-scrollbar,
        .custom-scrollbar::-webkit-scrollbar, 
        .time-slots-scrollbar::-webkit-scrollbar,
        #gridHorarios::-webkit-scrollbar,
        [id*="slots"]::-webkit-scrollbar {
            width: 9px !important;
            height: 9px !important;
        }
        html::-webkit-scrollbar-track,
        body::-webkit-scrollbar-track,
        ::-webkit-scrollbar-track,
        .custom-scrollbar::-webkit-scrollbar-track,
        .time-slots-scrollbar::-webkit-scrollbar-track,
        #gridHorarios::-webkit-scrollbar-track,
        [id*="slots"]::-webkit-scrollbar-track {
            background: color-mix(in srgb, ${sColor} 14%, #f1f5f9) !important;
            border-radius: 9999px !important;
        }
        html::-webkit-scrollbar-thumb,
        body::-webkit-scrollbar-thumb,
        ::-webkit-scrollbar-thumb,
        .custom-scrollbar::-webkit-scrollbar-thumb,
        .time-slots-scrollbar::-webkit-scrollbar-thumb,
        #gridHorarios::-webkit-scrollbar-thumb,
        [id*="slots"]::-webkit-scrollbar-thumb {
            background: ${sColor} !important;
            border-radius: 9999px !important;
            border: 2px solid #ffffff !important;
            box-shadow: 0 2px 6px color-mix(in srgb, ${sColor} 40%, transparent) !important;
        }
        html::-webkit-scrollbar-thumb:hover,
        body::-webkit-scrollbar-thumb:hover,
        ::-webkit-scrollbar-thumb:hover,
        .custom-scrollbar::-webkit-scrollbar-thumb:hover,
        .time-slots-scrollbar::-webkit-scrollbar-thumb:hover,
        #gridHorarios::-webkit-scrollbar-thumb:hover,
        [id*="slots"]::-webkit-scrollbar-thumb:hover {
            background: color-mix(in srgb, ${sColor} 85%, black) !important;
        }
        html, body, .custom-scrollbar, .time-slots-scrollbar, #gridHorarios, [id*="slots"] {
            scrollbar-width: thin !important;
            scrollbar-color: ${sColor} color-mix(in srgb, ${sColor} 14%, #f1f5f9) !important;
        }

        /* 1.e. Forzar que los textos de las franjas horarias (17:00 hs) jamás se dividan en 2 líneas */
        .time-slot, 
        .time-slot *, 
        .mini-time-slot, 
        .mini-time-slot *, 
        #timeSlots *, 
        #weeklyTimeSlots * {
            white-space: nowrap !important;
            word-break: keep-all !important;
        }

        /* 2. Bordes de Cards y Resaltado Hover con Color Secundario */
        .card-custom, 
        .bg-white.rounded-3xl, 
        div.border-slate-200, 
        div.border-slate-200\\/80, 
        .border-slate-100 {
            border-color: color-mix(in srgb, ${sColor} 30%, color-mix(in srgb, ${pColor} 15%, #e2e8f0)) !important;
            transition: border-color 0.3s ease, box-shadow 0.3s ease;
        }

        .card-custom:hover, 
        .bg-white.rounded-3xl:hover {
            border-color: ${sColor} !important;
            box-shadow: 0 10px 25px -5px color-mix(in srgb, ${sColor} 25%, transparent) !important;
        }

        /* 3. Colores Primarios y Botones de Acción/Guardado en todos los Módulos y Modales */
        .bg-primary, 
        button.bg-primary, 
        a.bg-primary, 
        .btn-primary, 
        .btn-cta,
        button[class*="bg-[#d11149]"],
        button[class*="bg-[#D11149]"],
        a[class*="bg-[#d11149]"],
        a[class*="bg-[#D11149]"],
        #btnConfigSubmit,
        #navSaveConfigBtn,
        #saveWebDataBtn,
        #navSaveWebDataBtn,
        #btnGuardarPerfil,
        #btnGuardarCupon,
        #btnGuardarCliente,
        #btnMejorarPlan,
        #btnVolverPanel,
        .btn-modal-confirm,
        #btnModalConfirm,
        #modalConfirmBtn,
        #btnConfirmAction,
        #btnCustomConfirm,
        #btnSaveCalendarConfig,
        #btnProfileSubmit,
        #btnTeamSubmit,
        #btnSubmitVerify,
        #btnAcceptConfirm,
        button[onclick*="saveHorariosDetalladosModal"],
        button[onclick*="abrirModalCrearCupon"],
        div[id*="Modal"] button[type="submit"]:not(.bg-red-500):not(.bg-red-600):not(#btnReportSubmit),
        div[id*="modal"] button[type="submit"]:not(.bg-red-500):not(.bg-red-600):not(#btnReportSubmit) { 
            background-color: ${btnColor} !important; 
            border-color: ${btnColor} !important;
            color: ${btnTextColor} !important;
        }

        .card-accent,
        div.card-accent[class*="bg-[#d11149]"],
        div.card-accent[class*="bg-[#D11149]"] {
            background-color: ${pColor} !important;
        }

        .text-primary { color: ${pColor} !important; }
        .border-primary { border-color: ${pColor} !important; }
        .hover\\:bg-primary\\/90:hover { background-color: color-mix(in srgb, ${btnColor} 90%, black) !important; }
        .focus\\:ring-primary:focus { --tw-ring-color: ${btnColor} !important; }
        .shadow-primary\\/30 { --tw-shadow-color: color-mix(in srgb, ${btnColor} 30%, transparent) !important; }
        .shadow-primary\\/20 { --tw-shadow-color: color-mix(in srgb, ${btnColor} 20%, transparent) !important; }

        .signature-glow,
        div[class*="from-[#d11149]"][class*="to-[#fc8712]"],
        div[class*="from-[#D11149]"][class*="to-[#FC8712]"],
        div[class*="from-[#d11149]"][class*="to-[#fc8712]"] {
            background: linear-gradient(135deg, ${btnColor} 0%, ${sColor} 100%) !important;
        }

        /* 4. Colores Secundarios (Destacados, Iconos, Badges, Botones Secundarios) */
        .bg-secondary, button.bg-secondary, .btn-secondary { background-color: ${sColor} !important; }
        .text-secondary { color: ${sColor} !important; }
        .border-secondary { border-color: ${sColor} !important; }
        
        .bg-secondary\\/10 { background-color: color-mix(in srgb, ${sColor} 12%, #ffffff) !important; color: ${sColor} !important; }
        .bg-secondary\\/20 { background-color: color-mix(in srgb, ${sColor} 20%, #ffffff) !important; color: ${sColor} !important; }

        /* Iconos de cabecera e insignias con acento secundario */
        .w-14.h-14.rounded-2xl,
        .w-13.h-13.rounded-2xl,
        .w-12.h-12.rounded-2xl {
            border-color: color-mix(in srgb, ${sColor} 40%, transparent) !important;
        }

        /* 5. Calendario y Franjas Horarias */
        /* Cuadrados del Calendario Mensual Disponibles */
        .calendar-day:not(.disabled), 
        .mini-calendar-day:not(.disabled),
        #calendarDays > div:not(.disabled):not(:empty) {
            background-color: color-mix(in srgb, ${pColor} 15%, #ffffff) !important;
            border: 1.5px solid color-mix(in srgb, ${sColor} 40%, #ffffff) !important;
            color: ${pColor} !important;
            font-weight: 800 !important;
        }

        /* Calendario Semanal (Cliente y Admin): Estética limpia y elegante basada en blancos */
        #adminWeeklyGrid > div:not(.disabled):not(:empty) {
            background-color: #ffffff !important;
            border: 1px solid #e2e8f0 !important;
            color: #0f172a !important;
            box-shadow: 0 4px 20px -8px rgba(15, 23, 42, 0.06) !important;
        }
        .dark #adminWeeklyGrid > div:not(.disabled):not(:empty) {
            background-color: #0f172a !important;
            border-color: #1e293b !important;
            color: #f8fafc !important;
        }
        #weeklyCalendarDays > div:not(.disabled):not(.selected):not(:empty) {
            background-color: #ffffff !important;
            border: 1px solid #e2e8f0 !important;
            color: #0f172a !important;
            box-shadow: 0 2px 10px -4px rgba(15, 23, 42, 0.05) !important;
        }
        #weeklyCalendarDays > div:not(.disabled):not(.selected):not(:empty):hover {
            border-color: ${pColor} !important;
            background-color: color-mix(in srgb, ${pColor} 4%, #ffffff) !important;
        }
        #weeklyCalendarDays > div.disabled {
            background-color: #f8fafc !important;
            border: 1px solid #f1f5f9 !important;
            color: #cbd5e1 !important;
            box-shadow: none !important;
            cursor: not-allowed !important;
        }
        #weeklyCalendarDays > div.selected {
            background: ${pColor} !important;
            color: #ffffff !important;
            border: 1.5px solid ${pColor} !important;
            font-weight: 800 !important;
            transform: translateY(-2px) !important;
            z-index: 10 !important;
            box-shadow: 0 10px 22px -6px color-mix(in srgb, ${pColor} 45%, transparent) !important;
        }
        #weeklyCalendarDays > div.selected .cal-day-number,
        #weeklyCalendarDays > div.selected span {
            color: #ffffff !important;
            text-shadow: none !important;
        }

        /* Cuadrados del Calendario Mensual Pasados, Cerrados o Deshabilitados */
        .calendar-day.disabled, 
        .mini-calendar-day.disabled,
        #calendarDays > div.disabled {
            background-color: color-mix(in srgb, ${pColor} 8%, #ffffff) !important;
            border: 1.5px solid transparent !important;
            color: color-mix(in srgb, ${pColor} 50%, #94a3b8) !important;
            box-shadow: none !important;
            cursor: not-allowed !important;
        }

        .dark .calendar-day.disabled, 
        .dark .mini-calendar-day.disabled,
        .dark #calendarDays > div.disabled {
            background-color: color-mix(in srgb, ${pColor} 12%, #0f172a) !important;
            border: 1.5px solid transparent !important;
            color: color-mix(in srgb, ${pColor} 40%, #64748b) !important;
            box-shadow: none !important;
            cursor: not-allowed !important;
        }

        /* Día Seleccionado / Activo (Calendario Mensual) */
        .calendar-day.selected, 
        .mini-calendar-day.selected, 
        #calendarDays > div.selected {
            background: ${pColor} !important;
            color: #ffffff !important;
            border: 3px solid ${sColor} !important;
            font-weight: 900 !important;
            transform: scale(1.07) !important;
            z-index: 10 !important;
            box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.88), 0 0 0 3px color-mix(in srgb, ${sColor} 45%, transparent), 0 12px 24px -4px color-mix(in srgb, ${pColor} 50%, transparent) !important;
        }
        /* Horario Seleccionado: limpio, nítido y sin desbordar ni cortarse en contenedores con scroll */
        .time-slot.selected,
        .mini-time-slot.selected {
            background: ${pColor} !important;
            color: #ffffff !important;
            border: 2px solid ${pColor} !important;
            font-weight: 800 !important;
            transform: none !important;
            z-index: 2 !important;
            box-shadow: 0 6px 16px -4px color-mix(in srgb, ${pColor} 45%, transparent) !important;
        }
        .calendar-day.selected .cal-day-number,
        #calendarDays > div.selected .cal-day-number {
            color: ${sColor} !important;
            text-shadow: 0 1px 2px rgba(0, 0, 0, 0.25) !important;
        }

        /* Hover de Franjas Horarias */
        .time-slot:hover:not(.booked),
        #weeklyTimeSlots > button:not(.disabled):hover {
            background-color: color-mix(in srgb, ${pColor} 6%, #ffffff) !important;
            border-color: ${pColor} !important;
            color: ${pColor} !important;
        }

        /* Navegación y Encabezados del Calendario */
        #monthYear, #selectedDateText, #weekRangeDisplay {
            color: ${pColor} !important;
            font-weight: 800 !important;
        }
        #weekMonthYear, #adminWeekMonthYear, #selectedDateLabel {
            color: #0f172a !important;
            font-weight: 800 !important;
        }
        .dark #weekMonthYear, .dark #adminWeekMonthYear, .dark #selectedDateLabel {
            color: #f8fafc !important;
        }
        button#prevMonth, button#nextMonth {
            background-color: color-mix(in srgb, ${pColor} 20%, #ffffff) !important;
            color: ${pColor} !important;
            border-color: color-mix(in srgb, ${pColor} 45%, #ffffff) !important;
        }
        button#prevWeek, button#nextWeek, button#adminPrevWeekBtn, button#adminNextWeekBtn {
            background-color: #ffffff !important;
            color: #334155 !important;
            border-color: #e2e8f0 !important;
        }
        button#prevWeek:hover, button#nextWeek:hover, button#adminPrevWeekBtn:hover, button#adminNextWeekBtn:hover {
            border-color: ${pColor} !important;
            color: ${pColor} !important;
            background-color: color-mix(in srgb, ${pColor} 6%, #ffffff) !important;
        }
        button#prevWeek:hover, button#nextWeek:hover, button#adminPrevWeekBtn:hover, button#adminNextWeekBtn:hover, button#prevMonth:hover, button#nextMonth:hover {
            background-color: color-mix(in srgb, ${pColor} 35%, #ffffff) !important;
            border-color: ${pColor} !important;
        }

        /* Botones de Acción y Paneles */
        #btnWeeklySubmit, #adminControls, #btnMultiSelect {
            border-color: color-mix(in srgb, ${pColor} 40%, #e2e8f0) !important;
        }

        /* Pestañas de Profesionales Activas / Inactivas con Gradiente */
        .prof-tab-pill.active, .tab-cal-active {
            background: linear-gradient(135deg, ${pColor} 0%, ${sColor} 100%) !important;
            color: #ffffff !important;
            border-color: ${sColor} !important;
            box-shadow: 0 4px 12px color-mix(in srgb, ${sColor} 30%, transparent) !important;
        }
        .prof-tab-pill:not(.active) {
            background-color: color-mix(in srgb, ${sColor} 10%, #ffffff) !important;
            color: ${sColor} !important;
            border-color: color-mix(in srgb, ${sColor} 35%, #e2e8f0) !important;
        }

        /* Avatar del Usuario en Navbar con Gradiente Primario a Secundario */
        #navAvatar:not(:has(img)) {
            background: linear-gradient(135deg, ${pColor} 0%, ${sColor} 100%) !important;
            color: #ffffff !important;
        }

        ${extraCss}

        /* Protección del logo institucional de Agendatina en Header/Footer */
        .font-brand.font-semibold.text-2xl.tracking-tight.text-\\[\\#d11149\\],
        #navAgendatinaBrand .text-\\[\\#d11149\\],
        header .font-brand .text-\\[\\#d11149\\],
        footer .font-brand .text-\\[\\#d11149\\] {
            color: #d11149 !important;
        }
        .font-brand.font-semibold.text-2xl.tracking-tight .text-\\[\\#fc8712\\],
        #navAgendatinaBrand .text-\\[\\#fc8712\\],
        header .font-brand .text-\\[\\#fc8712\\],
        footer .font-brand .text-\\[\\#fc8712\\] {
            color: #fc8712 !important;
        }
    `;
};

document.addEventListener('DOMContentLoaded', () => {
    if ((window.isPublicAgendatinaOfficialPage && window.isPublicAgendatinaOfficialPage()) || window.isPublicBusinessWebPage()) {
        const style = document.getElementById('agendatina-user-custom-colors');
        if (style) style.remove();
        return; // Preservar tema de Agendatina en páginas oficiales y web pública (web.js aplica los colores del negocio)
    }

    // En calendarios públicos de un negocio (?n=ruta o /ruta/calendario...), no pre-cargar colores cacheados de otro negocio
    if (window.isPublicBusinessCalendarPage()) {
        return;
    }

    // 1. Carga inmediata desde el almacenamiento local para renderizado instantáneo
    const cachedP = localStorage.getItem('user_color_primario');
    const cachedS = localStorage.getItem('user_color_secundario');
    const cachedExtra = localStorage.getItem('user_colores_extra_json');
    if (cachedP || cachedS || cachedExtra) {
        window.applyUserCustomColors(cachedP, cachedS, cachedExtra);
    }

    // 2. Sincronización obligatoria desde el servidor para que Dueño/Admin y Profesionales compartan siempre los mismos colores
    if (typeof loadCustomization === 'function') {
        loadCustomization();
    }
});

// --- LÓGICA DE HILO DE SOPORTE PARA CLIENTES / NEGOCIOS ---
window.abrirHiloSoporteCliente = function (idReporte, titulo) {
    let modal = document.getElementById('modalSoporteHiloCliente');
    if (!modal) {
        const div = document.createElement('div');
        div.innerHTML = `
        <div id="modalSoporteHiloCliente" class="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[9999] hidden flex items-center justify-center p-4 opacity-0 transition-opacity duration-300">
            <div id="modalSoporteHiloClienteContent" class="bg-white rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl relative transform scale-95 transition-transform duration-300">
                <button type="button" onclick="window.cerrarHiloSoporteCliente()" class="absolute top-4 right-4 text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-100 transition-colors">
                    <span class="material-symbols-outlined">close</span>
                </button>

                <div class="mb-4">
                    <div class="flex items-center gap-2 text-xs font-bold text-blue-600 uppercase tracking-wider mb-1">
                        <span class="material-symbols-outlined text-lg">support_agent</span>
                        <span>Soporte Técnico Agendatina</span>
                    </div>
                    <h3 class="text-xl font-extrabold text-slate-900 font-display" id="hiloClienteTitulo">Conversación de Soporte</h3>
                    <p class="text-xs text-slate-500 mt-1">Hilo directo de comunicación sobre tu reporte o solicitud.</p>
                </div>

                <div id="hiloClienteMensajes" class="bg-slate-50 rounded-2xl p-4 border border-slate-200 mb-4 max-h-60 overflow-y-auto space-y-3 text-xs">
                    <div class="text-center text-slate-400 font-medium">Cargando conversación...</div>
                </div>

                <form onsubmit="window.enviarRespuestaClienteSoporte(event)" class="space-y-3">
                    <input type="hidden" id="hiloClienteReporteId" value="">
                    <div>
                        <label class="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Responder a Soporte</label>
                        <textarea id="hiloClienteTextarea" rows="3" class="w-full bg-slate-50 border border-slate-200 rounded-2xl p-3 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-primary font-medium" placeholder="Escribe tu mensaje o respuesta a Soporte aquí..." required></textarea>
                    </div>
                    <div class="flex justify-end gap-3 pt-1">
                        <button type="button" onclick="window.cerrarHiloSoporteCliente()" class="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-5 py-2.5 rounded-xl text-xs transition-all">Cerrar</button>
                        <button type="submit" id="btnEnviarClienteSoporte" class="bg-primary hover:bg-primary/90 text-white font-extrabold px-6 py-2.5 rounded-xl text-xs transition-all shadow-md shadow-primary/20 flex items-center gap-1.5">
                            <span class="material-symbols-outlined text-[16px]">send</span> Enviar Respuesta
                        </button>
                    </div>
                </form>
            </div>
        </div>`;
        document.body.appendChild(div.firstElementChild);
        modal = document.getElementById('modalSoporteHiloCliente');
    }

    document.getElementById('hiloClienteReporteId').value = idReporte || '';
    if (titulo) document.getElementById('hiloClienteTitulo').textContent = titulo;

    const container = document.getElementById('hiloClienteMensajes');
    container.innerHTML = '<div class="text-center text-slate-400 font-medium">Cargando conversación...</div>';

    if (idReporte && idReporte > 0) {
        fetch(`backend/enviar_soporte.php?action=obtener_hilo&id_reporte=${idReporte}`)
            .then(r => r.json())
            .then(d => {
                if (d.success && d.data && d.data.length > 0) {
                    let html = '';
                    d.data.forEach(m => {
                        const isSuper = m.emisor === 'admin';
                        const f = new Date(m.fecha).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });
                        html += `
                            <div class="p-3 rounded-2xl ${isSuper ? 'bg-blue-50 border border-blue-100 text-blue-900 mr-4' : 'bg-primary/10 border border-primary/20 text-slate-900 ml-4'}">
                                <div class="flex justify-between items-center mb-1">
                                    <strong class="text-[11px] font-black">${isSuper ? '🛡️ Soporte Agendatina' : '👤 Tú'}</strong>
                                    <span class="text-[10px] text-slate-400">${f}</span>
                                </div>
                                <p class="leading-relaxed font-medium">${m.mensaje}</p>
                            </div>
                        `;
                    });
                    container.innerHTML = html;
                    container.scrollTop = container.scrollHeight;
                } else {
                    container.innerHTML = '<div class="text-center text-slate-400 text-xs py-2">Sin mensajes registrados aún. Escribe tu respuesta abajo.</div>';
                }
            })
            .catch(() => container.innerHTML = '<div class="text-center text-slate-400 text-xs py-2">Sin mensajes previos.</div>');
    } else {
        container.innerHTML = '<div class="text-center text-slate-400 text-xs py-2">Puedes enviar un mensaje directo al equipo de soporte de Agendatina.</div>';
    }

    const content = document.getElementById('modalSoporteHiloClienteContent');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    setTimeout(() => {
        modal.classList.remove('opacity-0');
        content.classList.remove('scale-95');
    }, 10);
};

window.cerrarHiloSoporteCliente = function () {
    const modal = document.getElementById('modalSoporteHiloCliente');
    if (!modal) return;
    const content = document.getElementById('modalSoporteHiloClienteContent');
    modal.classList.add('opacity-0');
    content.classList.add('scale-95');
    setTimeout(() => {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }, 300);
};

window.enviarRespuestaClienteSoporte = function (e) {
    e.preventDefault();
    const idReporte = document.getElementById('hiloClienteReporteId').value;
    const mensaje = document.getElementById('hiloClienteTextarea').value;
    const btn = document.getElementById('btnEnviarClienteSoporte');

    if (!mensaje.trim()) return;

    btn.disabled = true;
    btn.innerHTML = '<span class="material-symbols-outlined animate-spin text-[16px]">refresh</span> Enviando...';

    const formData = new FormData();
    formData.append('action', 'responder_cliente');
    formData.append('id_reporte', idReporte);
    formData.append('mensaje', mensaje);

    const csrfToken = document.cookie.match(/csrf_token=([^;]+)/)?.[1];
    if (csrfToken) formData.append('csrf_token', csrfToken);

    fetch('backend/enviar_soporte.php', { method: 'POST', body: formData })
        .then(r => r.json())
        .then(d => {
            btn.disabled = false;
            btn.innerHTML = '<span class="material-symbols-outlined text-[16px]">send</span> Enviar Respuesta';
            if (d.success) {
                document.getElementById('hiloClienteTextarea').value = '';
                if (idReporte) {
                    window.abrirHiloSoporteCliente(idReporte);
                } else {
                    window.cerrarHiloSoporteCliente();
                    alert('Tu mensaje fue enviado a Soporte correctamente.');
                }
            } else {
                alert(d.error || 'Error al enviar respuesta.');
            }
        })
        .catch(() => {
            btn.disabled = false;
            btn.innerHTML = '<span class="material-symbols-outlined text-[16px]">send</span> Enviar Respuesta';
            alert('Error de conexión con el servidor.');
        });
};

// ==========================================
// MÓDULO GLOBAL DE MEJORAR PLAN (UPGRADE PLAN)
// ==========================================

window.globalPricesData = null;
window.selectedUpgradeTarget = 'Premium';
window.isTrialUpgrade = false;
window.calculatedUpgradeAmount = 0;
window.upgradeBusinessData = null;
window.upgradeProfCount = 1;

window.fetchGlobalPrices = function (callback) {
    if (window.globalPricesData) {
        if (typeof callback === 'function') callback(window.globalPricesData);
        return;
    }
    fetch('backend/obtener_precios.php')
        .then(r => r.json())
        .then(res => {
            if (res && res.success && res.data) {
                window.globalPricesData = res.data;
            } else {
                window.globalPricesData = {
                    precio_basico: 8889,
                    precio_intermedio: 11111,
                    precio_premium: 16667,
                    descuento_porcentaje: 10,
                    dias_prueba_defecto: 30
                };
            }
            if (typeof callback === 'function') callback(window.globalPricesData);
        })
        .catch(() => {
            window.globalPricesData = {
                precio_basico: 8889,
                precio_intermedio: 11111,
                precio_premium: 16667,
                descuento_porcentaje: 10,
                dias_prueba_defecto: 30
            };
            if (typeof callback === 'function') callback(window.globalPricesData);
        });
};

window.getEffectivePrice = function (planName, profCount = 1, alumnosCount = null) {
    const prices = window.globalPricesData || {
        precio_basico: 8889,
        precio_intermedio: 11111,
        precio_premium: 35000,
        alumnos_incluidos_premium: 100,
        precio_alumno_extra_premium: 700,
        descuento_porcentaje: 10
    };

    const p = (planName || '').toLowerCase();
    if (p.includes('premium') || p.includes('completo')) {
        const totalAlu = (alumnosCount !== null && alumnosCount !== undefined)
            ? parseInt(alumnosCount, 10) || 0
            : (parseInt(window.currentBusinessData?.alumnos_totales, 10) || 0);
        if (typeof window.calcPremiumAlumnosPricing === 'function') {
            return window.calcPremiumAlumnosPricing(totalAlu, prices).finalTotal;
        }
        const rawPremVal = parseFloat(prices.precio_premium);
        const basePrem = (!isNaN(rawPremVal) && rawPremVal > 0 && Math.round(rawPremVal) !== 16667) ? rawPremVal : 35000;
        const incl = parseInt(prices.alumnos_incluidos_premium, 10) || 100;
        const unitBase = parseFloat(prices.precio_alumno_extra_premium) || 1000;
        const extraAlu = Math.max(0, totalAlu - incl);
        let dPct = 0;
        if (extraAlu > 0) {
            if (totalAlu >= 500) dPct = Math.min(50, Math.max(0, parseInt(prices.prem_desc_500_600 ?? 50, 10) || 50));
            else if (totalAlu >= 400) dPct = Math.min(50, Math.max(0, parseInt(prices.prem_desc_400_500 ?? 40, 10) || 40));
            else if (totalAlu >= 300) dPct = Math.min(50, Math.max(0, parseInt(prices.prem_desc_300_400 ?? 30, 10) || 30));
            else dPct = Math.min(50, Math.max(0, parseInt(prices.prem_desc_100_200 ?? 20, 10) || 20));
        }
        return Math.round(basePrem + (extraAlu * Math.round(unitBase * (100 - dPct) / 100)));
    }

    let rawBase = parseFloat(prices.precio_basico);
    if (isNaN(rawBase) || rawBase <= 0) rawBase = 8889;

    if (p.includes('profesional') || p.includes('intermedio')) {
        rawBase = parseFloat(prices.precio_intermedio);
        if (isNaN(rawBase) || rawBase <= 0) rawBase = 11111;
    }

    let discPct = parseInt(prices.descuento_porcentaje);
    if (isNaN(discPct) || discPct < 0) discPct = 0;
    if (prices.descuento_hasta) {
        const exp = new Date(String(prices.descuento_hasta).replace(/-/g, '/'));
        if (!isNaN(exp.getTime()) && exp < new Date()) {
            discPct = 0;
        }
    }

    // Precio para 1 profesional con descuento base
    const finalOne = Math.round(rawBase * (100 - discPct) / 100);

    const count = Math.max(1, parseInt(profCount || 1));
    if (count === 1) {
        return finalOne;
    }

    // Descuento por equipo según cantidad de integrantes (5% adicional por profesional, máx 50%)
    let volumeDiscount = Math.min(50, count * 5);
    let totalBeforeVol = finalOne * count;
    let finalTotal = Math.round(totalBeforeVol * (1 - volumeDiscount / 100));

    return finalTotal;
};

window.ensureUpgradePlanModalExists = function () {
    if (document.getElementById('upgradePlanModal')) return;

    const modalHtml = `
    <div id="upgradePlanModal" class="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[9999] hidden flex items-center justify-center p-3 sm:p-4 overflow-y-auto opacity-0 transition-opacity duration-300">
        <div id="upgradePlanModalContent" class="bg-white rounded-3xl p-4 sm:p-6 md:p-8 max-w-4xl w-full shadow-2xl border border-slate-100 transform scale-95 transition-all duration-300 max-h-[90vh] my-auto overflow-y-auto">
            <!-- Header -->
            <div class="flex justify-between items-start mb-5 border-b border-slate-100 pb-4">
                <div>
                    <div class="flex items-center gap-2">
                        <span class="material-symbols-outlined text-purple-600 text-2xl">workspace_premium</span>
                        <h3 class="text-xl font-black text-slate-800">Mejorar o Cambiar de Plan</h3>
                    </div>
                    <p class="text-xs text-slate-500 mt-1">Elegí el plan que mejor se adapte a tu negocio y conocé los beneficios y el desglose de facturación.</p>
                </div>
                <button type="button" onclick="closeUpgradePlanModal()" class="text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100 transition-colors cursor-pointer">
                    <span class="material-symbols-outlined text-xl">close</span>
                </button>
            </div>

            <!-- Plan Actual Badge & Cantidad de Profesionales -->
            <div class="bg-purple-50/70 border border-purple-200/80 p-3.5 rounded-2xl mb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                <div class="flex flex-wrap items-center gap-2 text-xs">
                    <span class="font-extrabold text-purple-900 uppercase tracking-wider">Plan Actual:</span>
                    <span id="upgradeCurrentPlanBadge" class="font-black text-purple-700 bg-white px-2.5 py-1 rounded-xl shadow-xs">Básico</span>
                    <span id="upgradeProfCountBadge" class="hidden font-extrabold text-xs text-amber-900 bg-amber-100 border border-amber-300 px-2.5 py-1 rounded-xl shadow-2xs">--</span>
                </div>
                <span id="upgradeTrialOrCycleInfo" class="text-xs font-bold text-purple-600">--</span>
            </div>

            <!-- Comparación de Planes Seleccionables -->
            <div id="upgradeOptionsContainer" class="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                <!-- Tarjeta Plan Simple (Básico) -->
                <div id="cardPlanBasico" onclick="selectUpgradePlan('Basico')" class="cursor-pointer border-2 rounded-2xl p-4 sm:p-5 transition-all hover:shadow-md relative bg-white border-slate-200">
                    <div class="flex justify-between items-start mb-2">
                        <div>
                            <span class="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider bg-slate-100 px-2 py-0.5 rounded-md">Plan Inicial</span>
                            <h4 class="text-lg font-black text-slate-900 mt-1">Simple</h4>
                        </div>
                        <div class="text-right">
                            <span id="priceBadgeBasico" class="text-sm font-black text-slate-900 bg-slate-100 px-2.5 py-1 rounded-xl">$8.000<span class="text-[10px] font-normal text-slate-500">/mes</span></span>
                            <div id="priceBasicTeamNote" class="hidden text-[10px] font-extrabold text-emerald-600 mt-1"></div>
                        </div>
                    </div>
                    <p class="text-[11px] text-slate-500 mb-3 font-medium">Calendario online para organizar turnos sin complicaciones.</p>
                    <ul class="text-xs text-slate-600 space-y-2 my-3">
                        <li class="flex items-start gap-1.5"><span class="material-symbols-outlined text-emerald-500 text-base shrink-0">check_circle</span> <span>Calendario de turnos online 24/7</span></li>
                        <li class="flex items-start gap-1.5"><span class="material-symbols-outlined text-emerald-500 text-base shrink-0">check_circle</span> <span><strong>2 colores base</strong> de marca</span></li>
                        <li class="flex items-start gap-1.5"><span class="material-symbols-outlined text-emerald-500 text-base shrink-0">check_circle</span> <span>Notificaciones automáticas por email</span></li>
                        <li class="flex items-start gap-1.5"><span class="material-symbols-outlined text-emerald-500 text-base shrink-0">check_circle</span> <span>Días, horarios y descansos</span></li>
                        <li class="flex items-start gap-1.5 text-slate-400"><span class="material-symbols-outlined text-slate-300 text-base shrink-0">block</span> <span>Sin Agenda Virtual (Solo Calendario)</span></li>
                        <li class="flex items-start gap-1.5 text-slate-400"><span class="material-symbols-outlined text-slate-300 text-base shrink-0">block</span> <span>Sin Página Web propia ('mi-web')</span></li>
                    </ul>
                    <div class="mt-4 pt-3 border-t border-slate-100 text-right">
                        <span id="radioLabelBasico" class="text-xs font-bold text-slate-400 flex items-center justify-end gap-1"><span class="material-symbols-outlined text-base">radio_button_unchecked</span> <span class="text-slate-500">Seleccionar</span></span>
                    </div>
                </div>

                <!-- Tarjeta Plan Profesional -->
                <div id="cardPlanProfesional" onclick="selectUpgradePlan('Profesional')" class="cursor-pointer border-2 rounded-2xl p-4 sm:p-5 transition-all hover:shadow-md relative bg-white border-slate-200">
                    <div class="flex justify-between items-start mb-2">
                        <div>
                            <span class="text-[10px] font-extrabold text-[#d11149] uppercase tracking-wider bg-rose-100 px-2 py-0.5 rounded-md">★ Más Elegido</span>
                            <h4 class="text-lg font-black text-slate-900 mt-1">Profesional</h4>
                        </div>
                        <div class="text-right">
                            <span id="priceBadgeProfesional" class="text-sm font-black text-slate-900 bg-slate-100 px-2.5 py-1 rounded-xl">$10.000<span class="text-[10px] font-normal text-slate-500">/mes</span></span>
                            <div id="priceProfTeamNote" class="hidden text-[10px] font-extrabold text-emerald-600 mt-1"></div>
                        </div>
                    </div>
                    <p class="text-[11px] text-slate-500 mb-3 font-medium">Agenda virtual interactiva y página web de reservas propia.</p>
                    <ul class="text-xs text-slate-600 space-y-2 my-3">
                        <li class="flex items-start gap-1.5"><span class="material-symbols-outlined text-emerald-500 text-base shrink-0">check_circle</span> <span class="font-bold text-slate-800">Todo lo del Plan Simple</span></li>
                        <li class="flex items-start gap-1.5"><span class="material-symbols-outlined text-emerald-500 text-base shrink-0">check_circle</span> <span><strong>Agenda Virtual interactiva</strong> con reservas</span></li>
                        <li class="flex items-start gap-1.5"><span class="material-symbols-outlined text-emerald-500 text-base shrink-0">check_circle</span> <span><strong>Página Web propia</strong> de reservas ('mi-web')</span></li>
                        <li class="flex items-start gap-1.5"><span class="material-symbols-outlined text-emerald-500 text-base shrink-0">check_circle</span> <span><strong>3 colores</strong> (2 base + 1 extra a elección)</span></li>
                        <li class="flex items-start gap-1.5"><span class="material-symbols-outlined text-emerald-500 text-base shrink-0">check_circle</span> <span>Equipo con roles y permisos</span></li>
                        <li class="flex items-start gap-1.5 text-slate-400"><span class="material-symbols-outlined text-slate-300 text-base shrink-0">block</span> <span>Sin Clases por cupos grupales ni pases</span></li>
                    </ul>
                    <div class="mt-4 pt-3 border-t border-slate-100 text-right">
                        <span id="radioLabelProfesional" class="text-xs font-bold text-slate-400 flex items-center justify-end gap-1"><span class="material-symbols-outlined text-base">radio_button_unchecked</span> <span class="text-slate-500">Seleccionar</span></span>
                    </div>
                </div>

                <!-- Tarjeta Plan Premium -->
                <div id="cardPlanPremium" onclick="selectUpgradePlan('Premium')" class="cursor-pointer border-2 rounded-2xl p-4 sm:p-5 transition-all hover:shadow-md relative bg-white border-slate-200">
                    <div class="flex justify-between items-start mb-2">
                        <div>
                            <span class="text-[10px] font-extrabold text-amber-700 uppercase tracking-wider bg-amber-100 px-2 py-0.5 rounded-md">El más Completo</span>
                            <h4 class="text-lg font-black text-slate-900 mt-1">Premium</h4>
                        </div>
                        <div class="text-right">
                            <span id="priceBadgePremium" class="text-sm font-black text-purple-700 bg-purple-100 px-2.5 py-1 rounded-xl">$15.000<span class="text-[10px] font-normal text-slate-500">/mes</span></span>
                            <div id="pricePremTeamNote" class="hidden text-[10px] font-extrabold text-emerald-600 mt-1"></div>
                        </div>
                    </div>
                    <p class="text-[11px] text-slate-500 mb-3 font-medium">Clases grupales por cupos, portal del alumno y pases.</p>
                    <ul class="text-xs text-slate-600 space-y-2 my-3">
                        <li class="flex items-start gap-1.5"><span class="material-symbols-outlined text-emerald-500 text-base shrink-0">check_circle</span> <span class="font-bold text-slate-800">Todo lo del Plan Profesional</span></li>
                        <li class="flex items-start gap-1.5"><span class="material-symbols-outlined text-emerald-500 text-base shrink-0">check_circle</span> <span><strong>Clases por Cupos</strong> y grilla semanal en vivo</span></li>
                        <li class="flex items-start gap-1.5"><span class="material-symbols-outlined text-emerald-500 text-base shrink-0">check_circle</span> <span><strong>Portal del Alumno</strong> ('alumno.html')</span></li>
                        <li class="flex items-start gap-1.5"><span class="material-symbols-outlined text-emerald-500 text-base shrink-0">check_circle</span> <span><strong>Paquetes de Pases</strong> y control de créditos</span></li>
                        <li class="flex items-start gap-1.5"><span class="material-symbols-outlined text-emerald-500 text-base shrink-0">check_circle</span> <span><strong>5 colores</strong> (2 base + hasta 3 extras)</span></li>
                        <li class="flex items-start gap-1.5"><span class="material-symbols-outlined text-emerald-500 text-base shrink-0">check_circle</span> <span>Soporte prioritario 24/7</span></li>
                    </ul>
                    <div class="mt-4 pt-3 border-t border-slate-100 text-right">
                        <span id="radioLabelPremium" class="text-xs font-bold text-slate-400 flex items-center justify-end gap-1"><span class="material-symbols-outlined text-base">radio_button_unchecked</span> <span class="text-slate-500">Seleccionar</span></span>
                    </div>
                </div>
            </div>

            <!-- Desglose de Facturación y Prorrateo -->
            <div class="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 sm:p-5 mb-6 text-xs text-slate-700 space-y-3">
                <h5 class="font-extrabold text-slate-900 text-sm flex items-center gap-1.5 border-b border-slate-200 pb-2">
                    <span class="material-symbols-outlined text-purple-600 text-lg">receipt</span>
                    Desglose Económico de Facturación
                </h5>
                
                <div id="upgradeBreakdownDetails" class="space-y-2"></div>

                <div class="border-t border-slate-200 pt-3 flex items-center justify-between text-sm font-extrabold">
                    <span class="text-slate-800">Total a abonar HOY:</span>
                    <span id="upgradeTotalToday" class="text-lg text-emerald-600">$0</span>
                </div>
            </div>

            <!-- Botones de Acción -->
            <div class="flex flex-col sm:flex-row items-center justify-end gap-3">
                <button type="button" onclick="closeUpgradePlanModal()" class="w-full sm:w-auto px-5 py-3 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 text-xs transition-colors cursor-pointer">
                    Cancelar
                </button>
                <button type="button" id="btnConfirmUpgradePlan" onclick="confirmPlanUpgradeAction()" class="w-full sm:w-auto px-6 py-3 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-extrabold text-xs shadow-md shadow-purple-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer">
                    <span class="material-symbols-outlined text-base">rocket_launch</span> Confirmar Cambio de Plan
                </button>
            </div>
        </div>
    </div>
    `;

    document.body.insertAdjacentHTML('beforeend', modalHtml);
};

window.openUpgradePlanModal = function (defaultTarget) {
    window.ensureUpgradePlanModalExists();

    window.fetchGlobalPrices(() => {
        fetch('backend/perfil.php').then(r => r.json()).then(data => {
            if (!data || !data.business) return;
            window.upgradeBusinessData = data.business;

            const b = data.business;
            const profCount = Math.max(1, parseInt(b.max_profesionales || b.cant_profesionales || 1));
            window.upgradeProfCount = profCount;

            const curPlanRaw = b.plan || 'Basico';
            const curPlanNorm = (curPlanRaw.toLowerCase().includes('profesional') || curPlanRaw.toLowerCase().includes('intermedio')) ? 'Profesional' :
                ((curPlanRaw.toLowerCase().includes('premium') || curPlanRaw.toLowerCase().includes('completo')) ? 'Premium' : 'Basico');

            const badge = document.getElementById('upgradeCurrentPlanBadge');
            if (badge) badge.textContent = (curPlanNorm === 'Basico') ? 'Simple (Básico)' : curPlanNorm;

            const profBadge = document.getElementById('upgradeProfCountBadge');
            if (profBadge) {
                if (profCount > 1) {
                    const volDisc = Math.min(50, profCount * 5);
                    profBadge.textContent = `${profCount} Profesionales (-${volDisc}% OFF equipo)`;
                    profBadge.className = 'font-extrabold text-xs text-emerald-900 bg-emerald-100 border border-emerald-300 px-2.5 py-1 rounded-xl shadow-2xs';
                } else {
                    profBadge.textContent = '1 Profesional';
                    profBadge.className = 'font-bold text-xs text-purple-900 bg-purple-100/80 border border-purple-200 px-2.5 py-1 rounded-xl shadow-2xs';
                }
                profBadge.classList.remove('hidden');
            }

            // Mostrar todas las opciones de planes (Simple, Profesional, Premium)
            const cardBas = document.getElementById('cardPlanBasico');
            const cardProf = document.getElementById('cardPlanProfesional');
            const cardPrem = document.getElementById('cardPlanPremium');
            if (cardBas) cardBas.classList.remove('hidden');
            if (cardProf) cardProf.classList.remove('hidden');
            if (cardPrem) cardPrem.classList.remove('hidden');

            // Determinar objetivo inicial por defecto normalizado
            if (defaultTarget) {
                let dtNorm = 'Basico';
                const dt = String(defaultTarget).toLowerCase().trim();
                if (dt.includes('prem') || dt.includes('completo')) dtNorm = 'Premium';
                else if (dt.includes('prof') || dt.includes('intermedio')) dtNorm = 'Profesional';
                window.selectedUpgradeTarget = dtNorm;
            } else if (curPlanNorm === 'Premium') {
                window.selectedUpgradeTarget = 'Profesional';
            } else if (curPlanNorm === 'Profesional') {
                window.selectedUpgradeTarget = 'Premium';
            } else {
                window.selectedUpgradeTarget = 'Profesional';
            }

            const pBas = window.getEffectivePrice('Basico', profCount);
            const pProf = window.getEffectivePrice('Profesional', profCount);
            const pPrem = window.getEffectivePrice('Premium', profCount);

            const bBas = document.getElementById('priceBadgeBasico');
            const bProf = document.getElementById('priceBadgeProfesional');
            const bPrem = document.getElementById('priceBadgePremium');
            if (bBas) bBas.innerHTML = `$${pBas.toLocaleString('es-AR')}<span class="text-[10px] font-normal text-slate-500">/mes</span>`;
            if (bProf) bProf.innerHTML = `$${pProf.toLocaleString('es-AR')}<span class="text-[10px] font-normal text-slate-500">/mes</span>`;
            if (bPrem) bPrem.innerHTML = `$${pPrem.toLocaleString('es-AR')}<span class="text-[10px] font-normal text-slate-500">/mes</span>`;

            const noteBas = document.getElementById('priceBasicTeamNote');
            const noteProf = document.getElementById('priceProfTeamNote');
            const notePrem = document.getElementById('pricePremTeamNote');
            if (profCount > 1) {
                const volDisc = Math.min(50, profCount * 5);
                const perPersonBas = Math.round(pBas / profCount);
                const perPersonProf = Math.round(pProf / profCount);
                const perPersonPrem = Math.round(pPrem / profCount);
                if (noteBas) { noteBas.textContent = `$${perPersonBas.toLocaleString('es-AR')} c/u • -${volDisc}% OFF`; noteBas.classList.remove('hidden'); }
                if (noteProf) { noteProf.textContent = `$${perPersonProf.toLocaleString('es-AR')} c/u • -${volDisc}% OFF`; noteProf.classList.remove('hidden'); }
                if (notePrem) { notePrem.textContent = `$${perPersonPrem.toLocaleString('es-AR')} c/u • -${volDisc}% OFF`; notePrem.classList.remove('hidden'); }
            } else {
                if (noteBas) noteBas.classList.add('hidden');
                if (noteProf) noteProf.classList.add('hidden');
                if (notePrem) notePrem.classList.add('hidden');
            }

            window.selectUpgradePlan(window.selectedUpgradeTarget);

            const modal = document.getElementById('upgradePlanModal');
            const content = document.getElementById('upgradePlanModalContent');
            if (modal && content) {
                modal.classList.remove('hidden');
                modal.classList.add('flex');
                setTimeout(() => {
                    modal.classList.remove('opacity-0');
                    content.classList.remove('scale-95');
                }, 10);
            }
        }).catch(err => {
            console.error('Error al abrir modal de plan:', err);
        });
    });
};

window.closeUpgradePlanModal = function () {
    const modal = document.getElementById('upgradePlanModal');
    const content = document.getElementById('upgradePlanModalContent');
    if (!modal) return;
    modal.classList.add('opacity-0');
    if (content) content.classList.add('scale-95');
    setTimeout(() => {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }, 300);
};

window.selectUpgradePlan = function (planTarget) {
    let targetNorm = 'Basico';
    if (typeof planTarget === 'string') {
        const pt = planTarget.toLowerCase().trim();
        if (pt.includes('prem') || pt.includes('completo')) targetNorm = 'Premium';
        else if (pt.includes('prof') || pt.includes('intermedio')) targetNorm = 'Profesional';
        else targetNorm = 'Basico';
    }
    window.selectedUpgradeTarget = targetNorm;

    const b = window.upgradeBusinessData || {};
    const curPlanRaw = b.plan || 'Basico';
    const curPlanNorm = (curPlanRaw.toLowerCase().includes('profesional') || curPlanRaw.toLowerCase().includes('intermedio')) ? 'Profesional' :
        ((curPlanRaw.toLowerCase().includes('premium') || curPlanRaw.toLowerCase().includes('completo')) ? 'Premium' : 'Basico');

    const plans = [
        { id: 'Basico', card: document.getElementById('cardPlanBasico'), radio: document.getElementById('radioLabelBasico'), name: 'Simple' },
        { id: 'Profesional', card: document.getElementById('cardPlanProfesional'), radio: document.getElementById('radioLabelProfesional'), name: 'Profesional' },
        { id: 'Premium', card: document.getElementById('cardPlanPremium'), radio: document.getElementById('radioLabelPremium'), name: 'Premium' }
    ];

    plans.forEach(p => {
        if (!p.card) return;
        const isCurrent = (p.id === curPlanNorm);
        const isSelected = (p.id === targetNorm);

        if (isSelected) {
            p.card.className = 'cursor-pointer border-2 rounded-2xl p-4 sm:p-5 transition-all hover:shadow-md relative bg-white border-purple-600 ring-2 ring-purple-600/30 shadow-md';
            if (p.radio) {
                p.radio.innerHTML = '<span class="material-symbols-outlined text-base text-purple-600">check_circle</span> <span class="text-purple-700 font-extrabold">Seleccionado' + (isCurrent ? ' (Tu plan actual)' : '') + '</span>';
                p.radio.className = 'text-xs font-extrabold flex items-center justify-end gap-1';
            }
        } else {
            p.card.className = 'cursor-pointer border-2 rounded-2xl p-4 sm:p-5 transition-all hover:shadow-md relative bg-white ' + (isCurrent ? 'border-amber-300 bg-amber-50/20' : 'border-slate-200');
            if (p.radio) {
                if (isCurrent) {
                    p.radio.innerHTML = '<span class="material-symbols-outlined text-base text-amber-600">bookmark</span> <span class="text-amber-700 font-bold">Tu Plan Actual</span>';
                    p.radio.className = 'text-xs font-bold flex items-center justify-end gap-1';
                } else {
                    p.radio.innerHTML = '<span class="material-symbols-outlined text-base">radio_button_unchecked</span> <span class="text-slate-500">Seleccionar</span>';
                    p.radio.className = 'text-xs font-bold text-slate-400 hover:text-purple-600 flex items-center justify-end gap-1';
                }
            }
        }
    });

    window.renderUpgradeBreakdown();
};

window.renderUpgradeBreakdown = function () {
    if (!window.upgradeBusinessData) return;

    const b = window.upgradeBusinessData;
    const profCount = window.upgradeProfCount || 1;
    const estado = (b.estado_pago || 'prueba').toLowerCase();
    const curPlanRaw = b.plan || 'Basico';
    const curPlanNorm = (curPlanRaw.toLowerCase().includes('profesional') || curPlanRaw.toLowerCase().includes('intermedio')) ? 'Profesional' :
        ((curPlanRaw.toLowerCase().includes('premium') || curPlanRaw.toLowerCase().includes('completo')) ? 'Premium' : 'Basico');

    const container = document.getElementById('upgradeBreakdownDetails');
    const totalEl = document.getElementById('upgradeTotalToday');
    const btnConfirm = document.getElementById('btnConfirmUpgradePlan');
    const cycleInfoEl = document.getElementById('upgradeTrialOrCycleInfo');

    const targetPlan = window.selectedUpgradeTarget || 'Profesional';
    const priceCurrent = window.getEffectivePrice(curPlanNorm, profCount);
    const priceTarget = window.getEffectivePrice(targetPlan, profCount);

    const getRank = (p) => {
        if (p === 'Premium') return 3;
        if (p === 'Profesional') return 2;
        return 1;
    };

    const rankCurrent = getRank(curPlanNorm);
    const rankTarget = getRank(targetPlan);
    const isSame = (rankCurrent === rankTarget);
    const isDowngrade = (rankTarget < rankCurrent);
    const isUpgrade = (rankTarget > rankCurrent);

    const targetName = (targetPlan === 'Basico') ? 'Simple' : targetPlan;
    const curName = (curPlanNorm === 'Basico') ? 'Simple' : curPlanNorm;
    const volDisc = profCount > 1 ? Math.min(50, profCount * 5) : 0;
    const teamNote = profCount > 1 ? ` (${profCount} profesionales con -${volDisc}% OFF)` : ' (1 profesional)';

    if (isSame) {
        if (container) {
            container.innerHTML = `
                <div class="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs font-semibold flex items-center gap-2">
                    <span class="material-symbols-outlined text-amber-600 text-lg">info</span>
                    <span>Tu cuenta ya posee el <strong>Plan ${curName}</strong> activo. Seleccioná otro plan arriba para cambiar de plan.</span>
                </div>
            `;
        }
        if (totalEl) totalEl.textContent = '$0';
        if (btnConfirm) btnConfirm.classList.add('hidden');
        return;
    }

    if (btnConfirm) btnConfirm.classList.remove('hidden');

    const prices = window.globalPricesData || {};

    if (estado === 'prueba') {
        window.isTrialUpgrade = true;
        window.calculatedUpgradeAmount = 0;

        const fAlta = b.fecha_alta ? new Date(b.fecha_alta.replace(/-/g, '/')) : new Date();
        const today = new Date();
        const trialDaysUsed = Math.max(0, Math.floor((today - fAlta) / (1000 * 60 * 60 * 24)));
        const totalTrialConfigured = (b.dias_prueba && parseInt(b.dias_prueba) > 0) ? parseInt(b.dias_prueba) : (prices.dias_prueba_defecto || 30);
        const trialDaysRemaining = Math.max(0, totalTrialConfigured - trialDaysUsed);

        const nextBillingDate = new Date(fAlta);
        nextBillingDate.setDate(nextBillingDate.getDate() + totalTrialConfigured);
        const nextBillingStr = nextBillingDate.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
        const firstCycleEnd = new Date(nextBillingDate);
        firstCycleEnd.setMonth(firstCycleEnd.getMonth() + 1);
        const firstCycleEndStr = firstCycleEnd.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });

        if (cycleInfoEl) cycleInfoEl.textContent = `En prueba (${trialDaysRemaining} días restantes)`;

        if (container) {
            container.innerHTML = `
                <div class="flex justify-between items-center py-1">
                    <span class="text-slate-500 font-semibold">Estado Actual:</span>
                    <span class="font-extrabold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-lg">Período de Prueba Activo</span>
                </div>
                <div class="flex justify-between items-center py-1">
                    <span class="text-slate-500 font-semibold">Días de prueba restantes:</span>
                    <span class="font-extrabold text-slate-800">${trialDaysRemaining} días (de ${totalTrialConfigured} días totales)</span>
                </div>
                <div class="flex justify-between items-center py-1">
                    <span class="text-slate-500 font-semibold">Equipo configurado:</span>
                    <span class="font-extrabold text-purple-700">${profCount} ${profCount > 1 ? `profesionales (-${volDisc}% OFF por equipo)` : 'profesional'}</span>
                </div>
                <div class="bg-emerald-50 border border-emerald-200 text-emerald-900 p-2.5 rounded-xl text-[11px] font-semibold my-1">
                    ✨ ${isDowngrade ? 'Al cambiar al' : 'Conservás tus'} <strong>${trialDaysRemaining} días restantes</strong> de prueba con las funciones y condiciones del <strong>Plan ${targetName}</strong>${teamNote}. El cambio es inmediato y sin costo hoy ($0).
                </div>
                <div class="flex justify-between items-center py-1 border-t border-slate-200 pt-2">
                    <span class="text-slate-500 font-semibold">Valor del plan si continuás luego del ${nextBillingStr}:</span>
                    <span class="text-slate-500 font-semibold">Primer ciclo pago si continuás (${nextBillingStr} al ${firstCycleEndStr}):</span>
                    <span class="font-bold text-purple-700">$${priceTarget.toLocaleString('es-AR')}/mes</span>
                </div>
                <p class="text-[11px] text-slate-400 font-medium">Sin débito automático: al finalizar la prueba vos elegís si querés abonar para seguir usando el servicio.</p>
                <p class="text-[11px] text-slate-500 font-medium leading-relaxed">Pago al inicio del ciclo, sin débito automático: si decidís continuar al terminar tu prueba el ${nextBillingStr}, tenés los primeros 10 días para abonar el período (${nextBillingStr} al ${firstCycleEndStr}). A partir del día 11 sin pago registrado, el servicio se suspende automáticamente.</p>
            `;
        }

        if (totalEl) totalEl.textContent = '$0';
        if (btnConfirm) {
            btnConfirm.className = 'w-full sm:w-auto px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-md shadow-emerald-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer';
            btnConfirm.innerHTML = `<span class="material-symbols-outlined text-base">check_circle</span> Confirmar Cambio a Plan ${targetName} ($0 hoy)`;
        }

    } else {
        // Cuenta Activa / Pagada
        const fAltaObj = b.fecha_alta ? new Date(b.fecha_alta.replace(/-/g, '/')) : new Date();
        const cycleStart = b.ultimo_pago ? new Date(b.ultimo_pago.replace(/-/g, '/')) : fAltaObj;
        const today = new Date();
        const daysUsed = Math.min(30, Math.max(0, Math.floor((today - cycleStart) / (1000 * 60 * 60 * 24))));
        const daysRemaining = Math.max(0, 30 - daysUsed);

        const nextBillingDate = new Date(cycleStart);
        nextBillingDate.setDate(nextBillingDate.getDate() + 30);
        const nextBillingStr = nextBillingDate.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });

        if (cycleInfoEl) cycleInfoEl.textContent = `Ciclo en curso: ${daysUsed}d usados / ${daysRemaining}d restantes`;

        if (isDowngrade) {
            // DOWNGRADE en cuenta activa: sin costo hoy ($0), se aplica de inmediato y la cuota se ajusta en el próximo vencimiento
            window.isTrialUpgrade = false;
            window.calculatedUpgradeAmount = 0;

            if (container) {
                container.innerHTML = `
                    <div class="flex justify-between items-center py-1">
                        <span class="text-slate-500 font-semibold">Ciclo de facturación actual (30 días):</span>
                        <span class="font-bold text-slate-800">${daysUsed} días consumidos / ${daysRemaining} días restantes</span>
                    </div>
                    <div class="flex justify-between items-center py-1">
                        <span class="text-slate-500 font-semibold">Equipo configurado:</span>
                        <span class="font-extrabold text-purple-700">${profCount} ${profCount > 1 ? `profesionales (-${volDisc}% OFF por equipo)` : 'profesional'}</span>
                    </div>
                    <div class="bg-blue-50 border border-blue-200 text-blue-900 p-3 rounded-xl text-xs space-y-1.5 my-1">
                        <p class="font-bold flex items-center gap-1.5 text-blue-950">
                            <span class="material-symbols-outlined text-blue-600 text-base">arrow_downward</span> 
                            Cambio al Plan ${targetName} (Downgrade)
                        </p>
                        <p class="text-[11px] leading-relaxed text-blue-800">
                            Tu cuenta pasará al <strong>Plan ${targetName}</strong>${teamNote}. No tenés que abonar ninguna diferencia hoy (<strong>$0</strong>). Tu nueva cuota mensual de <strong>$${priceTarget.toLocaleString('es-AR')}/mes</strong> regirá a partir de tu próximo vencimiento (<strong>${nextBillingStr}</strong>).
                        </p>
                        <div class="text-[10px] text-blue-700 bg-white/70 p-2 rounded-lg border border-blue-100">
                            💡 <strong>Condiciones del Plan ${targetName}:</strong> Se mantendrán tus profesionales y reservas. Las funciones exclusivas de planes superiores (ej. página web propia o clases grupales por cupos) quedarán deshabilitadas según corresponda al Plan ${targetName}.
                        </div>
                    </div>
                    <div class="flex justify-between items-center py-1 border-t border-slate-200 pt-2">
                        <span class="text-slate-500 font-semibold">Próximo vencimiento (${nextBillingStr}):</span>
                        <span class="font-bold text-slate-800">$${priceTarget.toLocaleString('es-AR')}/mes</span>
                    </div>
                `;
            }

            if (totalEl) totalEl.textContent = '$0';
            if (btnConfirm) {
                btnConfirm.className = 'w-full sm:w-auto px-6 py-3 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-extrabold text-xs shadow-md shadow-purple-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer';
                btnConfirm.innerHTML = `<span class="material-symbols-outlined text-base">check_circle</span> Confirmar Cambio a Plan ${targetName} ($0 hoy)`;
            }

        } else {
            // UPGRADE en cuenta activa
            window.isTrialUpgrade = false;

            let diffToPay = 0;
            let creditUnused = 0;
            let costNewRemaining = 0;

            if (daysRemaining > 0) {
                creditUnused = Math.round((daysRemaining / 30) * priceCurrent);
                costNewRemaining = Math.round((daysRemaining / 30) * priceTarget);
                diffToPay = Math.max(0, costNewRemaining - creditUnused);
            } else {
                diffToPay = priceTarget;
            }

            window.calculatedUpgradeAmount = diffToPay;

            if (container) {
                container.innerHTML = `
                    <div class="flex justify-between items-center py-1">
                        <span class="text-slate-500 font-semibold">Ciclo de facturación actual (30 días):</span>
                        <span class="font-bold text-slate-800">${daysUsed} días consumidos / ${daysRemaining} días restantes</span>
                    </div>
                    <div class="flex justify-between items-center py-1">
                        <span class="text-slate-500 font-semibold">Equipo configurado:</span>
                        <span class="font-extrabold text-purple-700">${profCount} ${profCount > 1 ? `profesionales (-${volDisc}% OFF por equipo)` : 'profesional'}</span>
                    </div>
                    <div class="flex justify-between items-center py-1 text-red-600 font-semibold">
                        <span>Crédito a favor Plan ${curName} (${daysRemaining}d restantes):</span>
                        <span class="font-bold">-$${creditUnused.toLocaleString('es-AR')}</span>
                    </div>
                    <div class="flex justify-between items-center py-1 text-purple-700 font-semibold">
                        <span>Costo Plan ${targetName} (${daysRemaining}d restantes):</span>
                        <span class="font-bold">+$${costNewRemaining.toLocaleString('es-AR')}</span>
                    </div>
                    <div class="flex justify-between items-center py-1 border-t border-slate-200 pt-2">
                        <span class="text-slate-500 font-semibold">Próximo vencimiento (${nextBillingStr}):</span>
                        <span class="font-bold text-slate-800">$${priceTarget.toLocaleString('es-AR')}/mes</span>
                    </div>
                `;
            }

            if (totalEl) totalEl.textContent = `$${diffToPay.toLocaleString('es-AR')}`;
            if (btnConfirm) {
                btnConfirm.className = 'w-full sm:w-auto px-6 py-3 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-extrabold text-xs shadow-md shadow-purple-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer';
                btnConfirm.innerHTML = `<span class="material-symbols-outlined text-base">payments</span> Proceder al Pago ($${diffToPay.toLocaleString('es-AR')})`;
            }
        }
    }
};

window.confirmPlanUpgradeAction = function () {
    if (window.isTrialUpgrade || window.calculatedUpgradeAmount === 0) {
        const btn = document.getElementById('btnConfirmUpgradePlan');
        if (btn) { btn.disabled = true; btn.textContent = 'Procesando cambio...'; }

        fetch('backend/actualizar_plan.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ plan: window.selectedUpgradeTarget })
        })
            .then(r => r.json())
            .then(res => {
                if (res && res.success) {
                    window.closeUpgradePlanModal();

                    const pModal = document.getElementById('profileNoticeModal');
                    const pContent = document.getElementById('profileNoticeModalContent');
                    const modalTitle = document.getElementById('profileNoticeTitle');
                    const modalMsg = document.getElementById('profileNoticeMessage');

                    const planNameDisplay = (res.plan === 'Basico') ? 'Simple' : (res.plan || window.selectedUpgradeTarget);

                    if (pModal && pContent) {
                        if (modalTitle) modalTitle.textContent = '¡Plan Actualizado!';
                        if (modalMsg) modalMsg.textContent = res.message || `Tu cuenta ha sido actualizada exitosamente al Plan ${planNameDisplay}.`;
                        pModal.classList.remove('hidden');
                        setTimeout(() => { pModal.classList.remove('opacity-0'); pContent.classList.remove('scale-95'); }, 10);
                    } else if (typeof window.showToast === 'function') {
                        window.showToast(res.message || `¡Plan actualizado exitosamente al Plan ${planNameDisplay}!`, 'success');
                    } else {
                        alert(res.message || `¡Plan actualizado exitosamente al Plan ${planNameDisplay}!`);
                    }

                    setTimeout(() => { location.reload(); }, 1800);
                } else {
                    alert(res.error || 'Ocurrió un error al actualizar el plan.');
                    if (btn) { btn.disabled = false; window.renderUpgradeBreakdown(); }
                }
            }).catch(() => {
                alert('Error de conexión al procesar la actualización del plan.');
                if (btn) { btn.disabled = false; window.renderUpgradeBreakdown(); }
            });
    } else {
        window.location.href = 'pago.html?plan=' + encodeURIComponent(window.selectedUpgradeTarget) + '&monto=' + window.calculatedUpgradeAmount;
    }
};

// =========================================================================
// GESTIÓN MULTI-NEGOCIO (Detección, Ruedita Selector en Header y Perfil)
// =========================================================================
window.checkUserMultipleBusinesses = function () {
    fetch('backend/obtener_negocios_usuario.php')
        .then(r => r.json())
        .then(data => {
            if (!data.success || !data.has_multiple || !Array.isArray(data.negocios)) return;

            window.userBusinessesList = data.negocios;
            window.userActualBusinessId = data.actual_id_negocio;

            const pathname = (window.location.pathname || '').toLowerCase();
            const isDashboard = pathname.endsWith('dashboard.html') || pathname.endsWith('dashboard') || pathname === '/' || pathname === '';

            // 1. Inyectar el botón de cambio de negocio (flechas circulares) únicamente en dashboard.html
            const headerContainer = document.getElementById('navBusinessNameHeader') || document.getElementById('dashboardBusinessName');
            if (headerContainer) {
                if (isDashboard) {
                    if (!document.getElementById('navSwitchBizBtn')) {
                        const btn = document.createElement('button');
                        btn.id = 'navSwitchBizBtn';
                        btn.type = 'button';
                        btn.onclick = function (e) {
                            e.preventDefault();
                            e.stopPropagation();
                            window.openGlobalSwitchBusinessModal();
                        };
                        btn.className = 'p-1 rounded-lg text-slate-500 hover:text-purple-600 hover:bg-slate-200 transition-colors mr-1 inline-flex items-center cursor-pointer';
                        btn.title = 'Cambiar de negocio activo (Múltiples locales detectados)';
                        btn.innerHTML = '<span class="material-symbols-outlined text-[18px]">autorenew</span>';
                        headerContainer.insertBefore(btn, headerContainer.firstChild);
                    }
                } else {
                    const existingBtn = document.getElementById('navSwitchBizBtn');
                    if (existingBtn) existingBtn.remove();
                }
            }

            // 2. Renderizar lista informativa en perfil.html si existe perfilMultiBusinessSection
            const section = document.getElementById('perfilMultiBusinessSection');
            const listContainer = document.getElementById('perfilMultiBusinessList');
            if (section && listContainer) {
                section.classList.remove('hidden');
                listContainer.innerHTML = '';

                data.negocios.forEach(b => {
                    const card = document.createElement('div');
                    const isCurrent = b.is_current;
                    card.className = `p-4 rounded-2xl border flex items-center justify-between gap-3 transition-all ${isCurrent ? 'bg-purple-50/70 border-purple-300 ring-2 ring-purple-500/20' : 'bg-slate-50 border-slate-200'}`;

                    const roleBadge = b.rol === 'admin'
                        ? '<span class="bg-purple-100 text-purple-700 text-[10px] font-extrabold px-2 py-0.5 rounded-lg border border-purple-200">Administrador / Dueño</span>'
                        : '<span class="bg-blue-100 text-blue-700 text-[10px] font-extrabold px-2 py-0.5 rounded-lg border border-blue-200">Profesional</span>';

                    const activeBadge = isCurrent
                        ? '<span class="bg-emerald-500 text-white text-[10px] font-black px-2.5 py-1 rounded-full flex items-center gap-1 shadow-xs"><span class="w-1.5 h-1.5 rounded-full bg-white animate-pulse"></span> ACTIVO</span>'
                        : '<span class="text-[11px] font-bold text-slate-400 bg-slate-100 px-3 py-1.5 rounded-xl border border-slate-200">Cambio desde Dashboard</span>';

                    card.innerHTML = `
                        <div class="flex items-center gap-3">
                            <div class="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-purple-600 font-bold text-lg shrink-0 overflow-hidden shadow-xs">
                                ${b.logo ? `<img src="${b.logo}" class="w-full h-full object-cover">` : `<span class="material-symbols-outlined text-xl">storefront</span>`}
                            </div>
                            <div>
                                <h4 class="font-extrabold text-slate-900 text-sm">${b.nombre}</h4>
                                <div class="mt-0.5 flex items-center gap-2">${roleBadge}</div>
                            </div>
                        </div>
                        <div>${activeBadge}</div>
                    `;

                    listContainer.appendChild(card);
                });
            }
        })
        .catch(() => { });
};

window.openGlobalSwitchBusinessModal = function () {
    const pathname = (window.location.pathname || '').toLowerCase();
    const isDashboard = pathname.endsWith('dashboard.html') || pathname.endsWith('dashboard') || pathname === '/' || pathname === '';
    if (!isDashboard) {
        if (typeof showToast === 'function') {
            showToast('El cambio de negocio activo solo se permite desde el Dashboard principal.', 'warning');
        } else {
            alert('El cambio de negocio activo solo se permite desde el Dashboard principal.');
        }
        return;
    }

    let modal = document.getElementById('globalSwitchBusinessModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'globalSwitchBusinessModal';
        modal.className = 'fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[9999] hidden flex items-center justify-center p-4 opacity-0 transition-opacity duration-300';
        modal.innerHTML = `
            <div class="bg-white rounded-3xl shadow-2xl border border-slate-100 max-w-md w-full p-6 sm:p-8 transform scale-95 transition-transform duration-300" id="globalSwitchModalContent">
                <div class="flex justify-between items-center mb-4">
                    <div class="flex items-center gap-3">
                        <div class="w-10 h-10 rounded-2xl bg-purple-100 text-purple-600 flex items-center justify-center shrink-0">
                            <span class="material-symbols-outlined text-xl">storefront</span>
                        </div>
                        <div>
                            <h3 class="text-lg font-extrabold text-slate-900">Cambiar de Negocio</h3>
                            <p class="text-xs text-slate-500">Selecciona el local con el que deseas operar:</p>
                        </div>
                    </div>
                    <button type="button" onclick="window.closeGlobalSwitchBusinessModal()" class="text-slate-400 hover:text-slate-600 p-1"><span class="material-symbols-outlined">close</span></button>
                </div>
                <div id="globalSwitchBizList" class="space-y-3 max-h-72 overflow-y-auto pr-1"></div>
                <div id="globalSwitchMsg" class="hidden mt-3 p-3 rounded-xl text-xs font-semibold bg-red-50 text-red-600 border border-red-200 text-center"></div>
            </div>
        `;
        document.body.appendChild(modal);
    }

    const container = document.getElementById('globalSwitchBizList');
    if (container && Array.isArray(window.userBusinessesList)) {
        container.innerHTML = '';
        window.userBusinessesList.forEach(b => {
            const isCurrent = b.is_current;
            const card = document.createElement('div');
            card.className = `flex items-center justify-between p-3.5 border rounded-2xl transition-all ${isCurrent ? 'bg-purple-50/80 border-purple-300' : 'bg-slate-50 border-slate-200 hover:border-purple-500 hover:bg-purple-50/40 cursor-pointer'}`;

            const roleBadge = b.rol === 'admin'
                ? '<span class="bg-purple-100 text-purple-700 text-[10px] font-extrabold px-2 py-0.5 rounded-lg border border-purple-200">Administrador / Dueño</span>'
                : '<span class="bg-blue-100 text-blue-700 text-[10px] font-extrabold px-2 py-0.5 rounded-lg border border-blue-200">Profesional</span>';

            const activeStatus = isCurrent
                ? '<span class="bg-emerald-500 text-white text-[10px] font-black px-2.5 py-1 rounded-full flex items-center gap-1"><span class="w-1.5 h-1.5 rounded-full bg-white animate-pulse"></span> ACTIVO</span>'
                : '<span class="text-xs font-bold text-purple-600 group-hover:underline">Seleccionar</span>';

            card.innerHTML = `
                <div class="flex items-center gap-3">
                    <div class="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-purple-600 font-bold text-lg shrink-0 overflow-hidden shadow-xs">
                        ${b.logo ? `<img src="${b.logo}" class="w-full h-full object-cover">` : `<span class="material-symbols-outlined text-xl">storefront</span>`}
                    </div>
                    <div>
                        <h4 class="font-extrabold text-slate-800 text-sm">${b.nombre}</h4>
                        <div class="mt-0.5">${roleBadge}</div>
                    </div>
                </div>
                <div>${activeStatus}</div>
            `;

            if (!isCurrent) {
                card.onclick = function () {
                    window.switchActiveBusiness(b.id_negocio);
                };
            }

            container.appendChild(card);
        });
    }

    const content = document.getElementById('globalSwitchModalContent');
    modal.classList.remove('hidden');
    setTimeout(() => {
        modal.classList.remove('opacity-0');
        if (content) {
            content.classList.remove('scale-95', 'animate-modal-pop');
            void content.offsetWidth;
            content.classList.add('animate-modal-pop');
        }
    }, 10);
};

window.closeGlobalSwitchBusinessModal = function () {
    const modal = document.getElementById('globalSwitchBusinessModal');
    const content = document.getElementById('globalSwitchModalContent');
    if (!modal) return;
    modal.classList.add('opacity-0');
    if (content) {
        content.classList.remove('animate-modal-pop');
        content.classList.add('scale-95');
    }
    setTimeout(() => { modal.classList.add('hidden'); }, 300);
};

window.switchActiveBusiness = function (idNegocio) {
    const pathname = (window.location.pathname || '').toLowerCase();
    const isDashboard = pathname.endsWith('dashboard.html') || pathname.endsWith('dashboard') || pathname === '/' || pathname === '';
    if (!isDashboard) {
        if (typeof showToast === 'function') {
            showToast('El cambio de negocio activo solo se permite desde el Dashboard principal.', 'warning');
        } else {
            alert('El cambio de negocio activo solo se permite desde el Dashboard principal.');
        }
        return;
    }

    const msgDiv = document.getElementById('globalSwitchMsg');
    if (msgDiv) msgDiv.classList.add('hidden');

    fetch('backend/cambiar_negocio.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_negocio: idNegocio })
    })
        .then(r => r.json())
        .then(data => {
            if (data.success) {
                window.location.reload();
            } else {
                if (msgDiv) {
                    msgDiv.textContent = data.error || 'Error al cambiar de negocio.';
                    msgDiv.classList.remove('hidden');
                }
            }
        })
        .catch(() => {
            if (msgDiv) {
                msgDiv.textContent = 'Error de conexión al cambiar de negocio.';
                msgDiv.classList.remove('hidden');
            }
        });
};

window.setModalScrollLock = function (isLocked) {
    if (isLocked) {
        document.documentElement.classList.add('modal-open');
        document.body.classList.add('modal-open');
    } else {
        document.documentElement.classList.remove('modal-open');
        document.body.classList.remove('modal-open');
    }
};

document.addEventListener('DOMContentLoaded', () => {
    const pLow = (window.location.pathname || '').toLowerCase();
    if (pLow.includes('login.html') || pLow.includes('registro.html') || pLow.includes('reset_password.html')) {
        return;
    }
    window.checkUserMultipleBusinesses();
});

// =========================================================================
// CUESTIONARIO DE CONFIGURACIÓN INICIAL (DASHBOARD)
// =========================================================================
(function () {
    const qState = {
        step: 1,
        totalSteps: 3,
        rubro: '',
        modalidad: 'turnos',
        days: new Set(['1', '2', '3', '4', '5', '6']),
        canAddProfs: false,
        maxProfSlots: 0,
        isPremium: false,
        bound: false,
        isDemoUser: false
    };

    function showQError(msg) {
        const box = document.getElementById('qErrorMsg');
        const txt = document.getElementById('qErrorText');
        if (!box || !txt) return;
        if (!msg) {
            box.classList.add('hidden');
            txt.textContent = '';
        } else {
            txt.textContent = msg;
            box.classList.remove('hidden');
        }
    }

    function updateQModalidadUI() {
        const mod = qState.modalidad;
        document.querySelectorAll('.q-mod-card').forEach(card => {
            const radio = card.querySelector('input[type="radio"]');
            const active = radio && radio.value === mod;
            if (radio) radio.checked = active;
            card.classList.toggle('border-primary', active);
            card.classList.toggle('bg-primary/5', active);
            card.classList.toggle('border-slate-200', !active);
            card.classList.toggle('bg-white', !active);
        });
        document.querySelectorAll('.q-svc-cupo-wrap').forEach(w => {
            w.classList.toggle('hidden', mod === 'turnos');
        });
        document.querySelectorAll('.q-svc-tipo-wrap').forEach(w => {
            w.classList.toggle('hidden', mod !== 'ambos');
        });
    }

    function updateQCalUI() {
        const checked = document.querySelector('input[name="qTipoCalendario"]:checked');
        const val = checked ? checked.value : 'clasico';
        document.querySelectorAll('.q-cal-card').forEach(card => {
            const radio = card.querySelector('input[type="radio"]');
            const active = radio && radio.value === val;
            card.classList.toggle('border-primary', active);
            card.classList.toggle('bg-primary/5', active);
            card.classList.toggle('border-slate-200', !active);
            card.classList.toggle('bg-white', !active);
        });
    }

    function renderQStep() {
        showQError('');
        const { step, totalSteps } = qState;
        for (let i = 1; i <= 4; i++) {
            const el = document.getElementById('qStep' + i);
            if (el) el.classList.toggle('hidden', i !== step);
        }

        const badge = document.getElementById('qStepBadge');
        if (badge) badge.textContent = `Paso ${step} de ${totalSteps}`;
        const bar = document.getElementById('qProgressBar');
        if (bar) bar.style.width = `${Math.round((step / totalSteps) * 100)}%`;

        document.querySelectorAll('#qStepIndicators [data-qind]').forEach(ind => {
            const num = parseInt(ind.getAttribute('data-qind'), 10);
            if (num === 4 && !qState.canAddProfs) {
                ind.classList.add('hidden');
                ind.classList.remove('flex');
                return;
            }
            if (num === 4 && qState.canAddProfs) {
                ind.classList.remove('hidden');
                ind.classList.add('flex');
            }
            if (num === step) {
                ind.className = 'flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary text-white whitespace-nowrap';
            } else if (num < step) {
                ind.className = 'flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-100 text-emerald-700 whitespace-nowrap';
            } else {
                ind.className = 'flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 text-slate-500 whitespace-nowrap';
            }
        });

        const btnPrev = document.getElementById('qBtnPrev');
        const btnNext = document.getElementById('qBtnNext');
        const btnSubmit = document.getElementById('qBtnSubmit');
        if (btnPrev) btnPrev.classList.toggle('hidden', step === 1);
        if (btnNext) btnNext.classList.toggle('hidden', step >= totalSteps);
        if (btnSubmit) btnSubmit.classList.toggle('hidden', step < totalSteps);
    }

    window.addQuestionnaireServiceRow = function () {
        const container = document.getElementById('qServicesContainer');
        if (!container) return;
        const row = document.createElement('div');
        row.className = 'q-svc-row grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end bg-slate-50 border border-slate-200 rounded-xl p-3 relative';
        const hideTipo = qState.modalidad !== 'ambos' ? 'hidden' : '';
        const hideCupo = qState.modalidad === 'turnos' ? 'hidden' : '';
        row.innerHTML = `
            <div class="sm:col-span-5">
                <label class="block text-[10px] font-bold text-slate-500 uppercase mb-1">Nombre del servicio *</label>
                <input type="text" class="q-svc-nombre w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold outline-none focus:border-primary" placeholder="Ej: Corte de cabello, Limpieza facial...">
            </div>
            <div class="sm:col-span-3">
                <label class="block text-[10px] font-bold text-slate-500 uppercase mb-1">Duración *</label>
                <select class="q-svc-duracion w-full bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-semibold outline-none focus:border-primary">
                    <option value="15">15 min</option>
                    <option value="30">30 min</option>
                    <option value="45">45 min</option>
                    <option value="60" selected>1 hora (60 min)</option>
                    <option value="75">1 h 15 min</option>
                    <option value="90">1 h 30 min</option>
                    <option value="120">2 horas</option>
                    <option value="150">2 h 30 min</option>
                    <option value="180">3 horas</option>
                </select>
            </div>
            <div class="sm:col-span-3">
                <label class="block text-[10px] font-bold text-slate-500 uppercase mb-1">Precio ($)</label>
                <input type="number" min="0" step="100" class="q-svc-precio w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold outline-none focus:border-primary" placeholder="Ej: 12000">
            </div>
            <div class="sm:col-span-1 flex justify-end">
                <button type="button" onclick="if(document.querySelectorAll('.q-svc-row').length>1){this.closest('.q-svc-row').remove();}" class="w-8 h-8 rounded-lg bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200 flex items-center justify-center cursor-pointer transition-colors" title="Quitar servicio">
                    <span class="material-symbols-outlined text-[16px]">delete</span>
                </button>
            </div>
            <div class="q-svc-tipo-wrap ${hideTipo} sm:col-span-6">
                <label class="block text-[10px] font-bold text-slate-500 uppercase mb-1">Modalidad</label>
                <select onchange="const cw=this.closest('.q-svc-row').querySelector('.q-svc-cupo-wrap'); if(cw) cw.classList.toggle('hidden', this.value!=='alumnos');" class="q-svc-tipo w-full bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-semibold outline-none focus:border-primary">
                    <option value="calendario">Turno individual</option>
                    <option value="alumnos">Clase grupal con cupos</option>
                </select>
            </div>
            <div class="q-svc-cupo-wrap ${hideCupo} sm:col-span-6">
                <label class="block text-[10px] font-bold text-slate-500 uppercase mb-1">Cupos por clase</label>
                <input type="number" min="2" max="200" value="10" class="q-svc-cupo w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold outline-none focus:border-primary">
            </div>
        `;
        container.appendChild(row);
    };

    window.addQuestionnaireProfRow = function () {
        const container = document.getElementById('qProfsContainer');
        if (!container) return;
        const currentRows = container.querySelectorAll('.q-prof-row').length;
        if (!qState.isPremium && currentRows >= qState.maxProfSlots) {
            showQError(`Tu plan permite agregar hasta ${qState.maxProfSlots} profesional(es) adicional(es).`);
            return;
        }
        showQError('');
        const row = document.createElement('div');
        row.className = 'q-prof-row grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end bg-slate-50 border border-slate-200 rounded-xl p-3';
        row.innerHTML = `
            <div class="sm:col-span-4">
                <label class="block text-[10px] font-bold text-slate-500 uppercase mb-1">Nombre completo *</label>
                <input type="text" class="q-prof-nombre w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold outline-none focus:border-primary" placeholder="Ej: Camila Pérez">
            </div>
            <div class="sm:col-span-4">
                <label class="block text-[10px] font-bold text-slate-500 uppercase mb-1">Correo electrónico *</label>
                <input type="email" class="q-prof-email w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold outline-none focus:border-primary" placeholder="camila@email.com">
            </div>
            <div class="sm:col-span-3">
                <label class="block text-[10px] font-bold text-slate-500 uppercase mb-1">Contraseña inicial</label>
                <input type="password" class="q-prof-pass w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold outline-none focus:border-primary" placeholder="Opcional (mín. 6)">
            </div>
            <div class="sm:col-span-1 flex justify-end">
                <button type="button" onclick="this.closest('.q-prof-row').remove();" class="w-8 h-8 rounded-lg bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200 flex items-center justify-center cursor-pointer transition-colors" title="Quitar profesional">
                    <span class="material-symbols-outlined text-[16px]">delete</span>
                </button>
            </div>
        `;
        container.appendChild(row);
    };

    function validateQStep(step) {
        if (step === 1) {
            if (!qState.rubro) {
                showQError('Elegí el tipo de negocio para continuar.');
                return false;
            }
            if (qState.rubro === 'Otro') {
                const otro = (document.getElementById('qRubroOtro')?.value || '').trim();
                if (!otro) {
                    showQError('Escribí de qué rubro es tu negocio.');
                    return false;
                }
            }
        } else if (step === 2) {
            if (qState.days.size === 0) {
                showQError('Seleccioná al menos un día de atención.');
                return false;
            }
            const ap = document.getElementById('qHoraApertura')?.value || '';
            const ci = document.getElementById('qHoraCierre')?.value || '';
            if (!ap || !ci || ci <= ap) {
                showQError('La hora de cierre debe ser posterior a la hora de apertura.');
                return false;
            }
            const di = document.getElementById('qDescansoInicio')?.value || '';
            const df = document.getElementById('qDescansoFin')?.value || '';
            if ((di && !df) || (!di && df) || (di && df && df <= di)) {
                showQError('Revisá el horario de descanso (completá ambos y que el fin sea posterior al inicio).');
                return false;
            }
        } else if (step === 3) {
            const rows = Array.from(document.querySelectorAll('.q-svc-row'));
            const valid = rows.filter(r => (r.querySelector('.q-svc-nombre')?.value || '').trim() !== '' && parseInt(r.querySelector('.q-svc-duracion')?.value || 0, 10) > 0);
            if (valid.length === 0) {
                showQError('Cargá al menos un servicio con nombre y duración para activar tu calendario.');
                return false;
            }
        }
        showQError('');
        return true;
    }

    window.questionnaireNextStep = function () {
        if (!validateQStep(qState.step)) return;
        if (qState.step < qState.totalSteps) {
            qState.step++;
            renderQStep();
        }
    };

    window.questionnairePrevStep = function () {
        if (qState.step > 1) {
            qState.step--;
            renderQStep();
        }
    };

    window.submitSetupQuestionnaire = async function () {
        for (let i = 1; i <= 3; i++) {
            if (!validateQStep(i)) {
                qState.step = i;
                renderQStep();
                return;
            }
        }

        const servicios = Array.from(document.querySelectorAll('.q-svc-row')).map(r => {
            const nombre = (r.querySelector('.q-svc-nombre')?.value || '').trim();
            const duracion = parseInt(r.querySelector('.q-svc-duracion')?.value || 0, 10);
            const precio = parseFloat(r.querySelector('.q-svc-precio')?.value || 0) || 0;
            const tipoEl = r.querySelector('.q-svc-tipo');
            const tipo_servicio = qState.modalidad === 'clases' ? 'alumnos' : (qState.modalidad === 'turnos' ? 'calendario' : (tipoEl ? tipoEl.value : 'calendario'));
            const cupo_maximo = tipo_servicio === 'alumnos' ? (parseInt(r.querySelector('.q-svc-cupo')?.value || 10, 10) || 10) : 1;
            return { nombre, duracion, precio, tipo_servicio, cupo_maximo };
        }).filter(s => s.nombre !== '' && s.duracion > 0);

        const profesionales = [];
        if (qState.canAddProfs) {
            const profRows = Array.from(document.querySelectorAll('.q-prof-row'));
            for (const r of profRows) {
                const nombre = (r.querySelector('.q-prof-nombre')?.value || '').trim();
                const email = (r.querySelector('.q-prof-email')?.value || '').trim();
                const password = (r.querySelector('.q-prof-pass')?.value || '').trim();
                if (!nombre && !email) continue;
                if (!nombre || !email || !email.includes('@')) {
                    showQError('Completá nombre y correo válido para cada profesional (o quitá la fila vacía).');
                    return;
                }
                if (password && password.length < 6) {
                    showQError(`La contraseña de ${nombre} debe tener al menos 6 caracteres (o dejala vacía).`);
                    return;
                }
                profesionales.push({ nombre, email, password });
            }
        }

        const calChecked = document.querySelector('input[name="qTipoCalendario"]:checked');
        const payload = {
            rubro: qState.rubro,
            rubro_otro: (document.getElementById('qRubroOtro')?.value || '').trim(),
            modalidad: qState.modalidad,
            whatsapp: (document.getElementById('qWhatsapp')?.value || '').trim(),
            dias_trabajo: Array.from(qState.days).join(','),
            hora_apertura: document.getElementById('qHoraApertura')?.value || '09:00',
            hora_cierre: document.getElementById('qHoraCierre')?.value || '18:00',
            hora_descanso_inicio: document.getElementById('qDescansoInicio')?.value || '',
            hora_descanso_fin: document.getElementById('qDescansoFin')?.value || '',
            tipo_calendario: calChecked ? calChecked.value : 'clasico',
            servicios,
            profesionales
        };

        const btnSubmit = document.getElementById('qBtnSubmit');
        const btnText = document.getElementById('qBtnSubmitText');
        if (btnSubmit) btnSubmit.disabled = true;
        if (btnText) btnText.textContent = 'Guardando configuración...';
        showQError('');

        try {
            const res = await fetch('backend/guardar_cuestionario.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                showQError(data.error || 'No se pudo guardar la configuración. Intentá de nuevo.');
                if (btnSubmit) btnSubmit.disabled = false;
                if (btnText) btnText.textContent = 'Guardar y activar mi página';
                return;
            }

            const widget = document.getElementById('onboardingWidget');
            if (widget) {
                widget.classList.add('hidden');
                widget.style.display = 'none';
            }
            if (typeof showToast === 'function') {
                showToast('¡Listo! Tu calendario y servicios ya quedaron configurados.', 'success');
            }
            setTimeout(() => window.location.reload(), 1200);
        } catch (err) {
            showQError('Error de conexión al guardar. Verificá tu internet e intentá nuevamente.');
            if (btnSubmit) btnSubmit.disabled = false;
            if (btnText) btnText.textContent = 'Guardar y activar mi página';
        }
    };

    window.initSetupQuestionnaire = function (ctx) {
        const planLow = String(ctx.planStr || '').toLowerCase();
        const isPremium = planLow.includes('premium') || planLow.includes('completo');
        const maxProfs = isPremium ? 99 : Math.max(1, parseInt(ctx.profCount || ctx.business?.max_profesionales || 1, 10));
        qState.isPremium = isPremium;
        qState.canAddProfs = isPremium || maxProfs > 1;
        qState.maxProfSlots = isPremium ? 99 : Math.max(0, maxProfs - 1);
        qState.totalSteps = qState.canAddProfs ? 4 : 3;
        qState.isDemoUser = Boolean(ctx.isDemoUser);

        const badge = document.getElementById('qProfSlotsBadge');
        if (badge) {
            badge.textContent = isPremium ? 'Ilimitados (Plan Premium)' : `Hasta ${qState.maxProfSlots} adicional(es)`;
        }

        const webData = ctx.webData || {};
        if (webData.whatsapp_contacto) {
            const wEl = document.getElementById('qWhatsapp');
            if (wEl && !wEl.value) wEl.value = webData.whatsapp_contacto;
        }
        if (webData.hora_apertura) {
            const hA = document.getElementById('qHoraApertura');
            if (hA) hA.value = String(webData.hora_apertura).substring(0, 5);
        }
        if (webData.hora_cierre) {
            const hC = document.getElementById('qHoraCierre');
            if (hC) hC.value = String(webData.hora_cierre).substring(0, 5);
        }
        if (webData.tipo_calendario) {
            const r = document.querySelector(`input[name="qTipoCalendario"][value="${webData.tipo_calendario === 'semanal' ? 'semanal' : 'clasico'}"]`);
            if (r) r.checked = true;
        }

        if (!qState.bound) {
            qState.bound = true;

            document.querySelectorAll('.q-rubro-chip').forEach(btn => {
                btn.addEventListener('click', () => {
                    qState.rubro = btn.getAttribute('data-rubro') || '';
                    document.querySelectorAll('.q-rubro-chip').forEach(b => {
                        const act = b === btn;
                        b.classList.toggle('border-primary', act);
                        b.classList.toggle('bg-primary/10', act);
                        b.classList.toggle('text-primary', act);
                        b.classList.toggle('border-slate-200', !act);
                        b.classList.toggle('text-slate-700', !act);
                    });
                    const otroInput = document.getElementById('qRubroOtro');
                    if (otroInput) otroInput.classList.toggle('hidden', qState.rubro !== 'Otro');
                    showQError('');
                });
            });

            document.querySelectorAll('input[name="qModalidad"]').forEach(r => {
                r.addEventListener('change', () => {
                    qState.modalidad = r.value;
                    updateQModalidadUI();
                });
            });

            document.querySelectorAll('.q-day-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    const day = btn.getAttribute('data-day');
                    if (qState.days.has(day)) {
                        qState.days.delete(day);
                        btn.className = 'q-day-btn px-3.5 py-2 rounded-xl border text-xs font-bold bg-white text-slate-600 border-slate-200 cursor-pointer transition-all';
                    } else {
                        qState.days.add(day);
                        btn.className = 'q-day-btn px-3.5 py-2 rounded-xl border text-xs font-bold bg-primary text-white border-primary cursor-pointer transition-all';
                    }
                });
            });

            document.querySelectorAll('input[name="qTipoCalendario"]').forEach(r => {
                r.addEventListener('change', updateQCalUI);
            });
        }

        const svcContainer = document.getElementById('qServicesContainer');
        if (svcContainer && svcContainer.children.length === 0) {
            window.addQuestionnaireServiceRow();
        }
        const profContainer = document.getElementById('qProfsContainer');
        if (profContainer && profContainer.children.length === 0 && qState.canAddProfs) {
            window.addQuestionnaireProfRow();
        }

        updateQModalidadUI();
        updateQCalUI();
        renderQStep();
    };
})();

// =========================================================================
// BUSCADOR INTELIGENTE DE MÓDULOS (DASHBOARD)
// =========================================================================
window.initDashboardModuleSearch = function (webData, business) {
    const input = document.getElementById('dashboardModuleSearch');
    const resultsBox = document.getElementById('dashboardSearchResults');
    const clearBtn = document.getElementById('btnClearDashSearch');
    if (!input || !resultsBox || input.dataset.dashSearchBound === '1') return;
    input.dataset.dashSearchBound = '1';

    const calHref = (webData && webData.tipo_calendario === 'semanal') ? 'calendarioSemanal.html' : 'calendarioMensual.html';
    const normalize = (str) => String(str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    const SEARCH_ITEMS = [
        { title: 'Calendario y vista de turnos', module: 'Calendario', desc: 'Ver horarios disponibles, bloquear días y cargar turnos.', href: calHref, icon: 'calendar_month', cardId: 'cardCalendario', keywords: 'calendario turno fecha bloquear dia libre feriado mensual semanal horario' },
        { title: 'Bloquear días o feriados', module: 'Calendario', desc: 'Desactivar uno o varios días para que no reserven.', href: calHref, icon: 'event_busy', cardId: 'cardCalendario', keywords: 'bloquear vacaciones feriado cerrar dia descanso' },
        { title: 'Turnos pendientes y confirmados', module: 'Agenda Virtual', desc: 'Confirmar solicitudes, marcar asistencia y avisar por WhatsApp.', href: 'agenda.html', icon: 'menu_book', cardId: 'cardAgenda', keywords: 'agenda confirmar pendiente asistencia cancelar turno hoy historial vencido' },
        { title: 'Papelera de turnos eliminados', module: 'Agenda Virtual', desc: 'Restaurar o borrar definitivamente turnos cancelados.', href: 'agenda.html', icon: 'delete', cardId: 'cardAgenda', keywords: 'papelera borrado eliminado restaurar recuperar' },
        { title: 'Alumnos, cupos y pases', module: 'Alumnos / Clientes', desc: 'Grilla semanal de clases, pases, créditos y vencimientos.', href: 'clientes.html', icon: 'groups', cardId: 'cardClientes', keywords: 'alumnos clientes cupos clase grilla pase pases credito vencimiento gimnasio pilates asistencia' },
        { title: 'Crear o editar servicios', module: 'Servicios', desc: 'Configurar nombre, duración, precio, cupos y colores.', href: 'servicios.html', icon: 'spa', cardId: 'cardServicios', keywords: 'servicio servicios precio duracion tiempo minuto hora cupo grupo pase paquete' },
        { title: 'Equipo y profesionales', module: 'Equipo', desc: 'Agregar profesionales, editar correos y asignar permisos.', href: 'equipo.html', icon: 'badge', cardId: 'cardEquipo', keywords: 'profesional profesionales equipo empleado permiso rol agregar usuario' },
        { title: 'Horarios de atención y descanso', module: 'Ajustes', desc: 'Días laborables, apertura, cierre, descanso e intervalo.', href: 'ajustes.html', icon: 'schedule', cardId: 'cardAjustes', keywords: 'horario horarios apertura cierre descanso almuerzo dia lunes sabado intervalo anticipacion' },
        { title: 'Seña, alias y transferencias', module: 'Ajustes', desc: 'Configurar porcentaje de seña, CBU/alias y métodos de pago.', href: 'ajustes.html', icon: 'payments', cardId: 'cardAjustes', keywords: 'sena senia alias cbu transferencia pago mercado pago efectivo retencion comprobante' },
        { title: 'Cupones de descuento', module: 'Ajustes', desc: 'Activar descuentos automáticos y fidelización de clientes.', href: 'ajustes.html', icon: 'local_offer', cardId: 'cardAjustes', keywords: 'cupon cupones descuento promo retorno fidelizacion' },
        { title: 'Notificaciones por email y WhatsApp', module: 'Ajustes', desc: 'Resumen diario, avisos de reservas y listado de inscriptos.', href: 'ajustes.html', icon: 'notifications', cardId: 'cardAjustes', keywords: 'notificacion correo email mail whatsapp recordatorio aviso listado clase' },
        { title: 'Página web, portada y mapa', module: 'Editar Web', desc: 'Textos, fotos, certificados, Google Maps e Instagram.', href: 'mi-web.html', icon: 'language', cardId: 'cardMiWeb', keywords: 'web pagina portada mapa google maps ubicacion certificado foto galeria instagram' },
        { title: 'Logo, colores y enlace público', module: 'Mi Perfil', desc: 'Personalizar marca, paleta de colores y link del negocio.', href: 'perfil.html', icon: 'palette', cardId: 'cardPerfil', keywords: 'logo color colores paleta perfil enlace link url ruta nombre negocio' },
        { title: 'Cambiar contraseña o cuenta', module: 'Mi Perfil', desc: 'Verificar correo electrónico y actualizar tu contraseña.', href: 'perfil.html', icon: 'lock', cardId: 'cardPerfil', keywords: 'contrasena clave password verificar mail correo cuenta' },
        { title: 'Abonar plan / suscripción', module: 'Suscripción', desc: 'Ver estado de tu plan, vencimiento y subir comprobante.', href: 'pago.html', icon: 'credit_card', keywords: 'plan pagar pago suscripcion comprobante factura vencer vencimiento precio' },
        { title: 'Estadísticas y métricas', module: 'Estadísticas', desc: 'Visitas, ingresos estimados y servicios más reservados.', href: 'estadisticas.html', icon: 'analytics', cardId: 'cardEstadisticas', keywords: 'estadistica estadisticas metrica reporte ingreso visita grafico' },
        { title: 'Manual de uso', module: 'Ayuda', desc: 'Guía paso a paso para aprovechar todas las funciones.', href: 'manual.html', icon: 'help', keywords: 'ayuda manual tutorial guia duda soporte' }
    ];

    function isItemVisible(item) {
        if (!item.cardId) return true;
        const card = document.getElementById(item.cardId);
        if (!card) return true;
        if (card.classList.contains('hidden') || card.style.display === 'none') return false;
        return true;
    }

    function renderResults(query) {
        const q = normalize(query).trim();
        if (clearBtn) clearBtn.classList.toggle('hidden', q === '');
        if (!q) {
            resultsBox.classList.add('hidden');
            resultsBox.innerHTML = '';
            return;
        }

        const terms = q.split(/\s+/).filter(Boolean);
        const matches = SEARCH_ITEMS.filter(item => {
            if (!isItemVisible(item)) return false;
            const hay = normalize(`${item.title} ${item.module} ${item.desc} ${item.keywords}`);
            return terms.every(t => hay.includes(t));
        });

        if (matches.length === 0) {
            resultsBox.innerHTML = `
                <div class="px-5 py-6 text-center text-xs text-slate-500">
                    <span class="material-symbols-outlined text-2xl text-slate-300 block mb-1">search_off</span>
                    No encontramos un módulo para "<strong>${String(query).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]))}</strong>". Probá con <em>seña, horarios, alumnos, logo, servicios</em>.
                </div>
            `;
        } else {
            resultsBox.innerHTML = matches.map(m => `
                <a href="${m.href}" class="flex items-center gap-3.5 px-4 py-3 hover:bg-slate-50 border-b last:border-b-0 border-slate-100 transition-colors group">
                    <div class="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <span class="material-symbols-outlined text-[19px]">${m.icon}</span>
                    </div>
                    <div class="min-w-0 flex-1">
                        <div class="flex items-center gap-2 flex-wrap">
                            <span class="text-sm font-bold text-slate-800 group-hover:text-primary transition-colors">${m.title}</span>
                            <span class="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">${m.module}</span>
                        </div>
                        <p class="text-xs text-slate-500 truncate">${m.desc}</p>
                    </div>
                    <span class="material-symbols-outlined text-[18px] text-slate-300 group-hover:text-primary shrink-0">arrow_forward</span>
                </a>
            `).join('');
        }
        resultsBox.classList.remove('hidden');
    }

    input.addEventListener('input', () => renderResults(input.value));
    input.addEventListener('focus', () => { if (input.value.trim()) renderResults(input.value); });
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            resultsBox.classList.add('hidden');
        } else if (e.key === 'Enter') {
            const firstLink = resultsBox.querySelector('a');
            if (firstLink) {
                e.preventDefault();
                window.location.href = firstLink.getAttribute('href');
            }
        }
    });
    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            input.value = '';
            renderResults('');
            input.focus();
        });
    }
    document.addEventListener('click', (e) => {
        const wrapper = document.getElementById('dashboardSearchWrapper');
        if (wrapper && !wrapper.contains(e.target)) {
            resultsBox.classList.add('hidden');
        }
    });
};
