// backend/js/ajustes.js

document.addEventListener('DOMContentLoaded', () => {
    // Verificar sesión y mostrar badge si es Demo
    fetch('backend/perfil.php')
        .then(res => res.json())
        .then(data => {
            if (!data || !data.success || !data.business) {
                const errReason = (data && data.error) ? data.error : 'Sin respuesta válida de sesión en ajustes';
                console.error('⚠️ [Error de Carga - Ajustes] No se pudo volver a cargar la información. Motivo:', errReason);
                window.location.href = 'login.html';
                return;
            }
            if (data && data.success && data.business) {
                window.currentBusinessPlan = data.business.plan || 'Simple';
                if (typeof window.updateModoReservasVisibility === 'function') window.updateModoReservasVisibility(data.business.plan);
                const isDemo = (data.business.is_demo === true) || (data.user && data.user.email === 'demo@agendatina.site') || (data.business.ruta === 'demo');
                window.isDemoAccount = isDemo;

                // Detección y aplicación de vista exclusiva de horarios para profesionales
                const isProf = (data.user && (data.user.rol === 'profesional' || data.user.rol_en_local === 'profesional'));
                if (isProf) {
                    window.isProfessionalUser = true;
                    if (typeof window.applyProfessionalAjustesView === 'function') {
                        window.applyProfessionalAjustesView(data.user);
                    }
                }

                const badge = document.getElementById('adminSessionBadge');
                const badgeText = document.getElementById('adminSessionBadgeText');
                if (badge && isDemo) {
                    badge.classList.remove('hidden');
                    badge.classList.add('flex');
                    if (badgeText) badgeText.textContent = 'Modo Demo';
                }
                if (isDemo) {
                    const inpTrans = document.getElementById('configDatosTransferencia');
                    const demoWarn = document.getElementById('demoAliasWarning');
                    if (inpTrans) {
                        inpTrans.disabled = true;
                        inpTrans.title = "🔒 En Modo Demo no se permite modificar ni ingresar datos de transferencia bancaria.";
                        inpTrans.classList.add('bg-slate-100', 'cursor-not-allowed', 'opacity-70');
                    }
                    if (demoWarn) {
                        demoWarn.classList.remove('hidden');
                        demoWarn.classList.add('flex');
                    }
                }
            }
        }).catch((err) => {
            console.error('⚠️ [Error de Carga - Ajustes] Desconexión de red o fallo al volver a cargar información:', err);
            if (sessionStorage.getItem('is_demo_user') === 'true' && !sessionStorage.getItem('demo_retry_attempted')) {
                sessionStorage.setItem('demo_retry_attempted', 'true');
                window.location.href = 'demo.php';
            } else {
                sessionStorage.removeItem('is_demo_user');
                sessionStorage.removeItem('demo_retry_attempted');
                window.location.href = 'login.html';
            }
        });

    // Cargar la configuración actual cuando la página carga
    fetch(`backend/guardar_web.php`)
        .then(res => res.json())
        .then(data => {
            if (data && !data.error) {
                // Guardar la configuración para usarla en otros modales si es necesario
                window.businessWebConfig = data;
                if (data.plan) {
                    window.currentBusinessPlan = data.plan;
                    if (typeof window.updateModoReservasVisibility === 'function') {
                        window.updateModoReservasVisibility(data.plan);
                    }
                }

                if (data.color_primario || data.color_secundario || data.colores_extra_json) {
                    if (typeof window.applyUserCustomColors === 'function') {
                        window.applyUserCustomColors(data.color_primario, data.color_secundario, data.colores_extra_json);
                    }
                }

                const isDegradeActive = (data.usar_fondo_degrade == 1 || data.usar_fondo_degrade === '1' || data.usar_fondo_degrade === true);
                if (isDegradeActive) {
                    document.body.setAttribute('data-degrade', '1');
                    document.body.classList.add('calendar-degrade-active');
                } else {
                    document.body.removeAttribute('data-degrade');
                    document.body.classList.remove('calendar-degrade-active');
                }

                if (data.horarios_detallados_json) {
                    const hInp = document.getElementById('horariosDetalladosJsonInput');
                    if (hInp) hInp.value = data.horarios_detallados_json;
                }

                // Poblar el formulario con los datos cargados
                if (typeof applyCalendarConfigToForm === 'function') {
                    applyCalendarConfigToForm(data);
                }
                if (typeof window.renderHorariosDetalladosResumen === 'function') {
                    window.renderHorariosDetalladosResumen();
                }

                if (data.rol_usuario === 'profesional' || data.es_horario_personal === true) {
                    window.isProfessionalUser = true;
                    if (typeof window.applyProfessionalAjustesView === 'function') {
                        window.applyProfessionalAjustesView(data);
                    }
                }
            }
        })
        .catch(err => console.error('Error al cargar la configuración inicial:', err));

    // Escuchar cambios en vivo del checkbox de Fondo Degradé
    const degradeCheckbox = document.getElementById('configFondoDegrade');
    if (degradeCheckbox) {
        degradeCheckbox.addEventListener('change', (e) => {
            if (e.target.checked) {
                document.body.setAttribute('data-degrade', '1');
                document.body.classList.add('calendar-degrade-active');
            } else {
                document.body.removeAttribute('data-degrade');
                document.body.classList.remove('calendar-degrade-active');
            }
        });
    }

    const notifEmailCheckbox = document.getElementById('notificacionesEmail');
    if (notifEmailCheckbox) {
        notifEmailCheckbox.addEventListener('change', (e) => {
            const lblEmail = document.getElementById('lblNotifEmailStatus');
            if (lblEmail) {
                lblEmail.textContent = e.target.checked ? 'Activado' : 'Desactivado';
                lblEmail.className = e.target.checked ? 'ml-3 text-xs font-bold text-[#D11149]' : 'ml-3 text-xs font-bold text-slate-500 dark:text-slate-400';
            }
        });
    }

    // Escuchar cambios en vivo de Hora Apertura, Hora Cierre e Inicio/Fin de Descanso para sincronizar los tramos
    const inpApertura = document.getElementById('configHoraApertura');
    const inpCierre = document.getElementById('configHoraCierre');
    const inpDescansoInicio = document.getElementById('configHoraDescansoInicio');
    const inpDescansoFin = document.getElementById('configHoraDescansoFin');

    if (inpApertura) {
        inpApertura.addEventListener('change', () => window.handleGeneralHoursChange());
        inpApertura.addEventListener('input', () => window.handleGeneralHoursChange());
    }
    if (inpCierre) {
        inpCierre.addEventListener('change', () => window.handleGeneralHoursChange());
        inpCierre.addEventListener('input', () => window.handleGeneralHoursChange());
    }
    if (inpDescansoInicio) {
        inpDescansoInicio.addEventListener('change', () => window.handleGeneralHoursChange());
        inpDescansoInicio.addEventListener('input', () => window.handleGeneralHoursChange());
    }
    if (inpDescansoFin) {
        inpDescansoFin.addEventListener('change', () => window.handleGeneralHoursChange());
        inpDescansoFin.addEventListener('input', () => window.handleGeneralHoursChange());
    }

    // Manejar el envío del formulario de configuración del calendario
    const form = document.getElementById('calendarConfigForm');
    if (form) {
        form.addEventListener('submit', handleCalendarConfigSubmit);
    }
    
    // Inicializar estado del ayuda del intervalo de turnos
    if (typeof window.updateIntervalHelpText === 'function') {
        window.updateIntervalHelpText();
        if (typeof window.updateTiempoEntreTurnosHelp === 'function') window.updateTiempoEntreTurnosHelp();
        if (typeof window.initAjustesCardsStyling === 'function') window.initAjustesCardsStyling();
    }
});

window.currentAjustesCat = 'all';

window.initAjustesCardsStyling = function() {
    const markers = document.querySelectorAll('[data-ajustes-marker]');
    markers.forEach((m) => {
        const cat = m.getAttribute('data-ajustes-marker');
        const card = m.closest('.bg-white.rounded-2xl');
        if (card && cat) {
            card.setAttribute('data-ajustes-card', cat);
            const useSecondary = (cat === 'horarios' || cat === 'pagos' || cat === 'fidelizacion');
            card.style.borderTop = useSecondary
                ? '4px solid var(--color-secundario, #fc8712)'
                : '4px solid var(--color-primario, #d11149)';
        }
    });
};

window.selectAjustesCategory = function(cat) {
    window.currentAjustesCat = cat || 'all';
    const chips = document.querySelectorAll('#ajustesCategoryChips .ajustes-chip');
    chips.forEach(chip => {
        const c = chip.getAttribute('data-cat');
        const icon = chip.querySelector('.material-symbols-outlined');
        if (c === window.currentAjustesCat) {
            chip.className = 'ajustes-chip px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 shadow-sm text-white cursor-pointer';
            chip.style.backgroundColor = 'var(--color-primario, #d11149)';
            if (icon) icon.style.color = '#ffffff';
        } else {
            chip.className = 'ajustes-chip px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200/80 cursor-pointer';
            chip.style.backgroundColor = '';
            if (icon) {
                const useSec = (c === 'horarios' || c === 'pagos' || c === 'fidelizacion');
                icon.style.color = useSec ? 'var(--color-secundario, #fc8712)' : 'var(--color-primario, #d11149)';
            }
        }
    });
    window.filterAjustesSections();
};

window.applyProfessionalAjustesView = function(userData) {
    window.isProfessionalUser = true;
    if (userData && userData.nombre) {
        window.currentUserName = userData.nombre;
    }

    // 1. Títulos de página
    const pageTitle = document.getElementById('ajustesPageTitle');
    if (pageTitle) pageTitle.textContent = 'Ajustes';
    const pageSubtitle = document.getElementById('ajustesPageSubtitle');
    if (pageSubtitle) pageSubtitle.textContent = 'Configurá tus días de atención, horarios, descansos, métodos de pago, señas y cupones personales.';

    // 2. Banner informativo
    let profBanner = document.getElementById('profHorariosNoticeBanner');
    if (!profBanner) {
        profBanner = document.createElement('div');
        profBanner.id = 'profHorariosNoticeBanner';
        profBanner.className = 'p-4 sm:p-5 bg-gradient-to-r from-purple-50 via-indigo-50 to-purple-50 border border-purple-200/90 rounded-2xl flex items-start gap-3.5 text-purple-950 mb-6 shadow-xs';
        profBanner.innerHTML = `
            <div class="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                <span class="material-symbols-outlined text-2xl">badge</span>
            </div>
            <div class="flex-1 min-w-0">
                <h3 class="text-sm font-extrabold text-purple-900">Ajustes de Agenda, Cobros y Cupones Personales</h3>
                <p class="text-xs text-purple-700 mt-0.5 leading-relaxed">Estás configurando tu propia disponibilidad, métodos de pago, alias de transferencia para señas y cupones de descuento. Estos ajustes se aplican únicamente a tus turnos, sin alterar los datos del negocio.</p>
            </div>
        `;
        const formEl = document.getElementById('calendarConfigForm');
        if (formEl && formEl.parentNode) {
            formEl.parentNode.insertBefore(profBanner, formEl);
        }
    }

    // 3. Ocultar tarjeta simplificada heredada si existiera
    const cardTr = document.getElementById('cardTransferenciaProfesional');
    if (cardTr) {
        cardTr.classList.add('hidden');
        cardTr.style.setProperty('display', 'none', 'important');
    }

    // 4. Adaptar chips de categorías (ocultar diseño del calendario, turnos globales, modalidad y notificaciones)
    const hideChips = ['diseno', 'turnos', 'modalidad', 'notificaciones'];
    hideChips.forEach(cat => {
        const chip = document.querySelector(`.ajustes-chip[data-cat="${cat}"]`);
        if (chip) {
            chip.classList.add('hidden');
            chip.style.setProperty('display', 'none', 'important');
        }
    });

    const chipPagos = document.querySelector(`.ajustes-chip[data-cat="pagos"]`);
    if (chipPagos) {
        chipPagos.classList.remove('hidden');
        chipPagos.style.removeProperty('display');
    }

    const chipFidel = document.querySelector(`.ajustes-chip[data-cat="fidelizacion"]`);
    if (chipFidel) {
        chipFidel.innerHTML = '<span class="material-symbols-outlined text-[16px]" style="color: var(--color-secundario, #fc8712);">loyalty</span> Fidelización y Cupones';
        chipFidel.classList.remove('hidden');
        chipFidel.style.removeProperty('display');
    }

    // 5. Ocultar cards/secciones exclusivas del negocio (incluyendo diseño de calendario mensual/semanal y primer día)
    const adminCards = ['diseno', 'turnos', 'modalidad', 'notificaciones'];
    adminCards.forEach(cat => {
        const marker = document.querySelector(`[data-ajustes-marker="${cat}"]`);
        if (marker) {
            const card = marker.closest('.bg-white.rounded-2xl') || marker.parentElement;
            if (card) {
                card.classList.add('hidden');
                card.style.setProperty('display', 'none', 'important');
            }
        }
    });

    // Asegurar visible la sección completa de Métodos de Pago para el profesional con nota aclaratoria
    const markerPagos = document.querySelector(`[data-ajustes-marker="pagos"]`);
    if (markerPagos) {
        const cardPagos = markerPagos.closest('.bg-white.rounded-2xl') || markerPagos.parentElement;
        if (cardPagos) {
            cardPagos.classList.remove('hidden');
            cardPagos.style.removeProperty('display');
            const contPagos = cardPagos.querySelector('#metodosPagoContainer');
            if (contPagos && !document.getElementById('profPagosNotice')) {
                const notice = document.createElement('div');
                notice.id = 'profPagosNotice';
                notice.className = 'p-3.5 bg-amber-50/80 border border-amber-200/80 rounded-2xl flex items-start gap-2.5 text-amber-950 text-xs';
                notice.innerHTML = '<span class="material-symbols-outlined text-amber-600 text-[18px] shrink-0 mt-0.5">info</span><span>Estos métodos de pago, tu alias/CBU, porcentaje de seña y WhatsApp se aplicarán <strong>únicamente a los clientes que reserven turnos con vos</strong>. Si dejás el Alias o el WhatsApp en blanco, se usará automáticamente el del negocio.</span>';
                contPagos.parentNode.insertBefore(notice, contPagos);
            }
        }
    }

    // En fidelización: mostrar tanto mensajes automáticos de WhatsApp de retorno con descuento como mis cupones
    const markerFidel = document.querySelector(`[data-ajustes-marker="fidelizacion"]`);
    if (markerFidel) {
        const cardFidel = markerFidel.closest('.bg-white.rounded-2xl') || markerFidel.parentElement;
        if (cardFidel) {
            cardFidel.classList.remove('hidden');
            cardFidel.style.removeProperty('display');
            const h2 = cardFidel.querySelector('h2');
            if (h2) h2.textContent = 'Fidelización, WhatsApp de Retorno y Cupones';
            const sub = cardFidel.querySelector('p');
            if (sub) sub.textContent = 'Configurá los mensajes por WhatsApp para que tus clientes vuelvan con descuento y creá tus propios cupones.';
        }
    }

    // 6. Botones de guardar
    document.querySelectorAll('.btn-save-ajustes, #btnGuardarAjustesBottom, #btnGuardarAjustesTop').forEach(btn => {
        if (btn) btn.innerHTML = '<span class="material-symbols-outlined text-[18px]">check_circle</span> Guardar mis ajustes';
    });
};

window.filterAjustesSections = function() {
    const inp = document.getElementById('ajustesSearchInput');
    const clearBtn = document.getElementById('btnClearAjustesSearch');
    const query = (inp ? inp.value : '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (clearBtn) {
        clearBtn.classList.toggle('hidden', query.length === 0);
    }

    const cards = document.querySelectorAll('[data-ajustes-card]');
    let visibleCount = 0;
    const adminCards = ['diseno', 'turnos', 'modalidad', 'notificaciones'];

    cards.forEach(card => {
        const cat = card.getAttribute('data-ajustes-card');
        if (window.isProfessionalUser && adminCards.includes(cat)) {
            card.classList.add('hidden');
            card.style.setProperty('display', 'none', 'important');
            return;
        }

        const matchesCat = (window.currentAjustesCat === 'all' || cat === window.currentAjustesCat);
        let matchesQuery = true;
        if (query.length > 0) {
            const textContent = (card.innerText || card.textContent || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            matchesQuery = textContent.includes(query);
        }
        if (matchesCat && matchesQuery) {
            card.classList.remove('hidden');
            card.style.removeProperty('display');
            visibleCount++;
        } else {
            card.classList.add('hidden');
        }
    });

    const noRes = document.getElementById('ajustesNoSearchResults');
    if (noRes) {
        noRes.classList.toggle('hidden', visibleCount > 0);
    }
};

window.clearAjustesSearch = function() {
    const inp = document.getElementById('ajustesSearchInput');
    if (inp) inp.value = '';
    window.selectAjustesCategory('all');
};

window.updateTiempoEntreTurnosHelp = function() {
    const select = document.getElementById('configTiempoEntreTurnos');
    const customDiv = document.getElementById('divTiempoEntreTurnosCustom');
    const customInp = document.getElementById('inputTiempoEntreTurnosCustom');
    const helpText = document.getElementById('tiempoEntreTurnosHelpText');
    if (!select) return;

    const val = select.value;
    if (val === 'custom') {
        if (customDiv) customDiv.classList.remove('hidden');
        const customMins = Math.max(0, parseInt(customInp?.value, 10) || 10);
        if (helpText) {
            helpText.innerHTML = `☕ <strong>+${customMins} minutos de descanso entre turnos:</strong> Al generar los horarios en tu calendario, cada bloque sumará <strong>Duración del Servicio + ${customMins} min de descanso</strong>. En el último turno de la mañana o del día, el turno podrá reservarse igualmente aunque el descanso posterior caiga después del horario de cierre.`;
        }
    } else {
        if (customDiv) customDiv.classList.add('hidden');
        const mins = Math.max(0, parseInt(val, 10) || 0);
        if (mins === 0) {
            if (helpText) {
                helpText.innerHTML = `💡 <strong>Turnos continuos (0 min de descanso):</strong> Los turnos se generarán uno inmediatamente después del otro según la duración del servicio. Si deseas dejar unos minutos libres entre clientes, selecciona un tiempo arriba.`;
            }
        } else {
            if (helpText) {
                helpText.innerHTML = `☕ <strong>+${mins} minutos de descanso entre turnos:</strong> Por ejemplo, si un servicio dura 45 min y eliges ${mins} min de descanso, el siguiente turno disponible será a los ${45 + mins} min. En el último turno del turno/día no habrá problema con el descanso posterior al cierre.`;
            }
        }
    }
};

window.updateIntervalHelpText = function() {
    const select = document.getElementById('configIntervalo');
    const customDiv = document.getElementById('divIntervaloCustom');
    const helpText = document.getElementById('intervaloHelpText');
    if (!select) return;

    const val = select.value;

    if (val === 'custom') {
        if (customDiv) customDiv.classList.remove('hidden');
        if (helpText) {
            helpText.innerHTML = `<strong>⚙️ Modo Personalizado:</strong> Ingresa la cantidad exacta de minutos entre cada turno. Por ejemplo: si ingresas 20, en tu agenda se mostrarán horarios cada 20 minutos (10:00, 10:20, 10:40...).`;
        }
    } else {
        if (customDiv) customDiv.classList.add('hidden');
        
        if (val === 'servicio') {
            if (helpText) {
                helpText.innerHTML = `<strong>⚡ Según la Duración del Servicio (Recomendado):</strong> Los turnos de tu agenda se calculan dinámicamente según el tiempo que dura cada servicio (Ej: 1h 30m para uñas, 2hs para pestañas). Si un cliente reserva a las 9am de uñas (9:00 - 10:30), los siguientes turnos disponibles para ese profesional se adaptarán automáticamente a partir de las 10:30 hs.`;
            }
        } else {
            const mins = parseInt(val) || 30;
            let t2 = 10 * 60 + mins;
            let h2 = Math.floor(t2 / 60);
            let m2 = t2 % 60;
            let ex2 = `${h2}:${m2 < 10 ? '0' : ''}${m2}`;
            if (helpText) {
                helpText.innerHTML = `<strong>⏱️ Frecuencia fija de ${mins} minutos:</strong> En tu agenda figurarán bloques fijos de horarios cada ${mins} minutos (Ej: 10:00, ${ex2}, ...), independientemente de la duración del servicio.`;
            }
        }
    }
};

window.updateConfirmacionHelpText = function() {
    const select = document.getElementById('configConfirmacionAutomatica');
    const helpText = document.getElementById('confirmacionAutomaticaHelpText');
    if (!select || !helpText) return;

    const val = String(select.value);
    if (val === 'si' || val === '1' || val === 'true') {
        helpText.innerHTML = `<strong>⚡ Aprobación Automática:</strong> Cuando el cliente solicita la reserva desde tu web pública, el turno queda <span class="text-emerald-700 font-bold">Confirmado inmediatamente</span> en tu agenda sin requerir aprobación manual.`;
    } else {
        helpText.innerHTML = `<strong>⌛ Aprobación Manual desde la Web:</strong> La solicitud del cliente ingresa en estado <span class="text-amber-700 font-bold">Pendiente</span>. Recibirás la notificación en tu panel para que hagas clic en <strong>Aprobar</strong> o <strong>Rechazar</strong>.`;
    }
};

window.normalizeHorariosDetalladosKeys = function(obj) {
    if (!obj || typeof obj !== 'object') return {};
    const textToNumMap = {
        'lunes': '1', 'martes': '2', 'miercoles': '3', 'miércoles': '3',
        'jueves': '4', 'viernes': '5', 'sabado': '6', 'sábado': '6',
        'domingo': '0',
        'lun': '1', 'mar': '2', 'mie': '3', 'jue': '4', 'vie': '5', 'sab': '6', 'dom': '0',
        '1': '1', '2': '2', '3': '3', '4': '4', '5': '5', '6': '6', '0': '0'
    };
    const res = {};
    for (const [k, v] of Object.entries(obj)) {
        const cleanK = String(k).trim().toLowerCase();
        const numK = textToNumMap[cleanK] || cleanK;
        res[numK] = v;
    }
    return res;
};

window.applyCalendarConfigToForm = function(data) {
    if (!data) return;
    const form = document.getElementById('calendarConfigForm');
    if (!form) return;

    if (data.tipo_calendario) {
        const rad = form.querySelector(`input[name="tipo_calendario"][value="${data.tipo_calendario}"]`);
        if (rad) rad.checked = true;
    }

    if (data.usar_fondo_degrade !== undefined) {
        const chkDegrade = form.querySelector('#configFondoDegrade');
        if (chkDegrade) chkDegrade.checked = (data.usar_fondo_degrade == 1 || data.usar_fondo_degrade === '1' || data.usar_fondo_degrade === true);
    }

    if (data.notificaciones_email !== undefined) {
        const chkEmail = form.querySelector('#notificacionesEmail');
        const lblEmail = form.querySelector('#lblNotifEmailStatus');
        if (chkEmail) {
            const isEmailActive = (data.notificaciones_email == 1 || data.notificaciones_email === '1' || data.notificaciones_email === true);
            chkEmail.checked = isEmailActive;
            if (lblEmail) {
                lblEmail.textContent = isEmailActive ? 'Activado' : 'Desactivado';
                lblEmail.className = isEmailActive ? 'ml-3 text-xs font-bold text-[#D11149]' : 'ml-3 text-xs font-bold text-slate-500 dark:text-slate-400';
            }
        }
    }

    if (data.modo_reservas !== undefined) {
        const modoVal = data.modo_reservas || 'libre';
        if (typeof window.setModoReserva === 'function') window.setModoReserva(modoVal);
    }

    if (data.primer_dia_semana !== undefined) {
        window.setPrimerDiaSemana(String(data.primer_dia_semana));
    }

    const rawHDet = data.horarios_detallados_json;
    let parsedHDet = {};
    try {
        parsedHDet = typeof rawHDet === 'string' ? JSON.parse(rawHDet || '{}') : (rawHDet || {});
    } catch(e) { parsedHDet = {}; }
    const normalizedHDet = window.normalizeHorariosDetalladosKeys(parsedHDet);

    const sharedHours = (typeof window.computeSharedHoursFromHorarios === 'function')
        ? window.computeSharedHoursFromHorarios(normalizedHDet)
        : { hasCustom: false, isUniform: false };

    if (sharedHours.hasCustom && sharedHours.isUniform && sharedHours.apertura && sharedHours.cierre) {
        if (form.querySelector('#configHoraApertura')) form.querySelector('#configHoraApertura').value = sharedHours.apertura;
        if (form.querySelector('#configHoraCierre')) form.querySelector('#configHoraCierre').value = sharedHours.cierre;
        if (form.querySelector('#configHoraDescansoInicio')) form.querySelector('#configHoraDescansoInicio').value = sharedHours.descansoInicio || '';
        if (form.querySelector('#configHoraDescansoFin')) form.querySelector('#configHoraDescansoFin').value = sharedHours.descansoFin || '';
    } else {
        if (data.hora_apertura && form.querySelector('#configHoraApertura')) form.querySelector('#configHoraApertura').value = data.hora_apertura;
        if (data.hora_cierre && form.querySelector('#configHoraCierre')) form.querySelector('#configHoraCierre').value = data.hora_cierre;
        if (data.hora_descanso_inicio !== undefined && form.querySelector('#configHoraDescansoInicio')) form.querySelector('#configHoraDescansoInicio').value = data.hora_descanso_inicio || '';
        if (data.hora_descanso_fin !== undefined && form.querySelector('#configHoraDescansoFin')) form.querySelector('#configHoraDescansoFin').value = data.hora_descanso_fin || '';
    }
    if (typeof window.validateGeneralHoursLive === 'function') {
        window.validateGeneralHoursLive();
    }

    if (data.dias_trabajo !== undefined) {
        const diasArr = (typeof data.dias_trabajo === 'string') ? data.dias_trabajo.split(',') : (data.dias_trabajo || []);
        form.querySelectorAll('input[name="dias_trabajo"]').forEach(cb => {
            cb.checked = diasArr.includes(cb.value);
        });
    }

    if (data.turnos_simultaneos) form.querySelector('#configSimultaneos').value = data.turnos_simultaneos;
    
    if (data.confirmacion_automatica !== undefined) {
        const confVal = (data.confirmacion_automatica == 1 || data.confirmacion_automatica === '1' || data.confirmacion_automatica === 'si') ? 'si' : 'no';
        const selectConf = form.querySelector('#configConfirmacionAutomatica');
        if (selectConf) {
            selectConf.value = confVal;
            window.updateConfirmacionHelpText();
        }
    }

    if (data.anticipacion_turno_min !== undefined) {
        const totalMin = parseInt(data.anticipacion_turno_min) || 0;
        const h = Math.floor(totalMin / 60);
        const m = totalMin % 60;
        if (form.querySelector('#configAnticipacionH')) form.querySelector('#configAnticipacionH').value = h || '';
        if (form.querySelector('#configAnticipacionM')) form.querySelector('#configAnticipacionM').value = m || '';
        if (form.querySelector('#configAnticipacionMin')) form.querySelector('#configAnticipacionMin').value = totalMin;
    }

    if (data.anticipacion_cupos_min !== undefined) {
        const totalCuposMin = parseInt(data.anticipacion_cupos_min) || 0;
        const hc = Math.floor(totalCuposMin / 60);
        const mc = totalCuposMin % 60;
        if (form.querySelector('#configAnticipacionCuposH')) form.querySelector('#configAnticipacionCuposH').value = hc || '';
        if (form.querySelector('#configAnticipacionCuposM')) form.querySelector('#configAnticipacionCuposM').value = mc || '';
        if (form.querySelector('#configAnticipacionCuposMin')) form.querySelector('#configAnticipacionCuposMin').value = totalCuposMin;
    }

    const selectInter = form.querySelector('#configIntervalo');
    if (selectInter) {
        const valInter = data.intervalo_turnos ? String(data.intervalo_turnos) : 'servicio';
        const knownVals = ['servicio', '15', '30', '45', '60', '90', '120'];
        if (knownVals.includes(valInter)) {
            selectInter.value = valInter;
        } else {
            selectInter.value = 'custom';
            const customInp = form.querySelector('#inputIntervaloCustom');
            if (customInp) customInp.value = valInter;
        }
        window.updateIntervalHelpText();
        if (typeof window.updateTiempoEntreTurnosHelp === 'function') window.updateTiempoEntreTurnosHelp();
        if (typeof window.initAjustesCardsStyling === 'function') window.initAjustesCardsStyling();
    }

    const selectDescanso = form.querySelector('#configTiempoEntreTurnos');
    if (selectDescanso) {
        const valDesc = (data.tiempo_entre_turnos !== undefined && data.tiempo_entre_turnos !== null) ? String(parseInt(data.tiempo_entre_turnos, 10) || 0) : '0';
        const knownDesc = ['0', '5', '10', '15', '20', '30', '45', '60'];
        if (knownDesc.includes(valDesc)) {
            selectDescanso.value = valDesc;
        } else {
            selectDescanso.value = 'custom';
            const customDescInp = form.querySelector('#inputTiempoEntreTurnosCustom');
            if (customDescInp) customDescInp.value = valDesc;
        }
        if (typeof window.updateTiempoEntreTurnosHelp === 'function') window.updateTiempoEntreTurnosHelp();
    }

    if (data.limite_eliminacion_dias !== undefined) {
        const selectElim = form.querySelector('#configLimiteEliminacion');
        if (selectElim) selectElim.value = String(data.limite_eliminacion_dias);
    }

    if (data.auto_renovar_vencimiento !== undefined) {
        const selectAutoRen = form.querySelector('#configAutoRenovarVencimiento');
        if (selectAutoRen) selectAutoRen.value = data.auto_renovar_vencimiento;
    }

    if (data.datos_transferencia !== undefined || data.datos_transferencia_personal !== undefined) {
        const inpDatos = form.querySelector('#configDatosTransferencia');
        if (inpDatos) inpDatos.value = data.datos_transferencia || '';
    }

    if (data.porcentaje_sena !== undefined) {
        const inpSena = form.querySelector('#configPorcentajeSena');
        if (inpSena) {
            inpSena.value = data.porcentaje_sena || 50;
            window.updateSenaHelpText();
        }
    }

    if (data.reserva_sena_1h !== undefined) {
        const chkReserva1h = form.querySelector('#chkReservaSena1h');
        if (chkReserva1h) chkReserva1h.checked = (data.reserva_sena_1h == 1 || data.reserva_sena_1h === '1' || data.reserva_sena_1h === true);
    }

    if (data.whatsapp_comprobante !== undefined) {
        const inpWppComp = form.querySelector('#configWhatsappComprobante');
        if (inpWppComp) inpWppComp.value = data.whatsapp_comprobante || '';
    }

    if (data.enviar_msj_automaticos !== undefined) {
        const chkMsjAuto = form.querySelector('#chkEnviarMsjAutomaticos');
        if (chkMsjAuto) chkMsjAuto.checked = (data.enviar_msj_automaticos == 1 || data.enviar_msj_automaticos === '1' || data.enviar_msj_automaticos === true);
    }

    if (data.usar_cupones_descuento !== undefined) {
        const chkCupones = form.querySelector('#chkUsarCuponesDescuento');
        if (chkCupones) chkCupones.checked = (data.usar_cupones_descuento == 1 || data.usar_cupones_descuento === '1' || data.usar_cupones_descuento === true);
    }

    if (data.permitir_acumular_cupones !== undefined) {
        const chkAcum = form.querySelector('#chkPermitirAcumularCupones');
        if (chkAcum) chkAcum.checked = (data.permitir_acumular_cupones == 1 || data.permitir_acumular_cupones === '1' || data.permitir_acumular_cupones === true);
    }

    if (data.email_resumen_diario !== undefined) {
        const chkResumen = form.querySelector('#chkEmailResumenDiario');
        if (chkResumen) chkResumen.checked = (data.email_resumen_diario == 1 || data.email_resumen_diario === '1' || data.email_resumen_diario === true);
    }

    if (data.email_recordatorio_anticipacion !== undefined) {
        const selAntic = form.querySelector('#configEmailRecordatorioAnticipacion');
        if (selAntic) selAntic.value = String(data.email_recordatorio_anticipacion);
    }

    if (data.email_notif_inmediata !== undefined) {
        const chkInmed = form.querySelector('#chkEmailNotifInmediata');
        if (chkInmed) chkInmed.checked = (data.email_notif_inmediata == 1 || data.email_notif_inmediata === '1' || data.email_notif_inmediata === true);
    }

    const chkListadoClases = form.querySelector('#chkEmailListadoClases');
    const selListadoClasesMin = form.querySelector('#configEmailListadoClasesMin');
    const wrapListadoClasesMin = form.querySelector('#wrapEmailListadoClasesMin');
    const syncListadoClasesUi = () => {
        if (!chkListadoClases || !selListadoClasesMin) return;
        selListadoClasesMin.disabled = !chkListadoClases.checked;
        if (wrapListadoClasesMin) wrapListadoClasesMin.classList.toggle('opacity-50', !chkListadoClases.checked);
    };
    if (chkListadoClases && !chkListadoClases.dataset.boundListado) {
        chkListadoClases.dataset.boundListado = '1';
        chkListadoClases.addEventListener('change', syncListadoClasesUi);
    }
    if (data.email_listado_clases !== undefined && chkListadoClases) {
        chkListadoClases.checked = (data.email_listado_clases == 1 || data.email_listado_clases === '1' || data.email_listado_clases === true);
    }
    if (data.email_listado_clases_min !== undefined && selListadoClasesMin) {
        selListadoClasesMin.value = String(parseInt(data.email_listado_clases_min, 10) || 30);
    }
    syncListadoClasesUi();

    if (data.cupon_descuento_pct !== undefined) {
        const inpCuponPct = form.querySelector('#configCuponDescuentoPct');
        if (inpCuponPct) inpCuponPct.value = Math.max(1, Math.min(100, parseInt(data.cupon_descuento_pct) || 10));
    }

    if (data.cupon_duracion_horas !== undefined) {
        const selCuponDur = form.querySelector('#configCuponDuracionHoras');
        if (selCuponDur) selCuponDur.value = String(parseInt(data.cupon_duracion_horas) || 24);
    }

    if (data.dias_retorno_clientes !== undefined) {
        const inpDiasRetorno = form.querySelector('#configDiasRetornoClientes');
        if (inpDiasRetorno) inpDiasRetorno.value = parseInt(data.dias_retorno_clientes) || 30;
    }

    if (data.metodos_pago !== undefined) {
        const metodosArr = (typeof data.metodos_pago === 'string') ? data.metodos_pago.split(',') : (data.metodos_pago || []);
        form.querySelectorAll('input[name="metodos_pago_arr"]').forEach(cb => {
            if (!cb.disabled) {
                cb.checked = metodosArr.includes(cb.value);
            } else {
                cb.checked = false;
            }
        });
        window.toggleMetodosPagoDetails();
    }
    window.toggleReservaSena1hDetails();
    window.toggleFidelizacionDetails();
};

window.setPrimerDiaSemana = function(val) {
    const cleanVal = (String(val) === '0') ? '0' : '1';
    const inp = document.getElementById('configPrimerDiaSemana');
    if (inp) inp.value = cleanVal;

    const btnLunes = document.getElementById('btnPrimerDiaLunes');
    const btnDomingo = document.getElementById('btnPrimerDiaDomingo');
    if (btnLunes && btnDomingo) {
        if (cleanVal === '1') {
            btnLunes.className = 'px-5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition-all flex items-center gap-1.5 text-white shadow-md cursor-pointer';
            btnLunes.style.backgroundColor = 'var(--color-primario, #d11149)';
            btnLunes.innerHTML = '<span class="material-symbols-outlined text-[16px]">check_circle</span> Lunes';
            btnDomingo.className = 'px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 text-slate-600 hover:text-slate-900 hover:bg-white/60 cursor-pointer';
            btnDomingo.style.backgroundColor = '';
            btnDomingo.innerHTML = '<span class="material-symbols-outlined text-[16px] opacity-50">radio_button_unchecked</span> Domingo';
            // Domingo inactivo
        } else {
            btnDomingo.className = 'px-5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition-all flex items-center gap-1.5 text-white shadow-md cursor-pointer';
            btnDomingo.style.backgroundColor = 'var(--color-primario, #d11149)';
            btnDomingo.innerHTML = '<span class="material-symbols-outlined text-[16px]">check_circle</span> Domingo';
            btnLunes.className = 'px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 text-slate-600 hover:text-slate-900 hover:bg-white/60 cursor-pointer';
            btnLunes.style.backgroundColor = '';
            btnLunes.innerHTML = '<span class="material-symbols-outlined text-[16px] opacity-50">radio_button_unchecked</span> Lunes';
            // Lunes inactivo
        }
    }
};

window.toggleReservaSena1hDetails = function() {
    const chk1h = document.getElementById('chkReservaSena1h');
    const chk1hTurnos = document.getElementById('chkReservaSena1hTurnos');
    const div1h = document.getElementById('divDetallesReservaSena1h');
    const divAvisoTurnos = document.getElementById('divAvisoTurnosReservaSena1h');
    
    if (chk1h && chk1hTurnos) {
        chk1hTurnos.checked = chk1h.checked;
    }
    if (div1h && chk1h) {
        div1h.classList.toggle('hidden', !chk1h.checked);
    }
    if (divAvisoTurnos && chk1h) {
        divAvisoTurnos.classList.toggle('hidden', !chk1h.checked);
    }
};

window.syncReservaSena1hFromTurnos = function(isChecked) {
    const chk1h = document.getElementById('chkReservaSena1h');
    const chkTrans = document.getElementById('chkTransferencia');
    if (chk1h) {
        chk1h.checked = isChecked;
        if (isChecked && chkTrans && !chkTrans.checked) {
            chkTrans.checked = true;
            if (typeof window.toggleMetodosPagoDetails === 'function') window.toggleMetodosPagoDetails();
        }
        window.toggleReservaSena1hDetails();
    }
};

window.focusMetodosPagoSection = function(e) {
    if (e) e.preventDefault();
    const target = document.getElementById('chkTransferencia') || document.querySelector('[data-ajustes-marker="pagos"]');
    if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const chkTrans = document.getElementById('chkTransferencia');
        if (chkTrans && !chkTrans.checked) {
            chkTrans.checked = true;
            if (typeof window.toggleMetodosPagoDetails === 'function') window.toggleMetodosPagoDetails();
        }
        const inpDatos = document.getElementById('configDatosTransferencia');
        if (inpDatos) setTimeout(() => inpDatos.focus(), 400);
    }
};

window.toggleFidelizacionDetails = function() {
    const chkMsj = document.getElementById('chkEnviarMsjAutomaticos');
    const divDias = document.getElementById('divDetallesDiasRetorno');
    if (chkMsj && divDias) {
        divDias.classList.toggle('hidden', !chkMsj.checked);
    }

    const chkCupon = document.getElementById('chkUsarCuponesDescuento');
    const divCupon = document.getElementById('divDetallesCuponesDescuento');
    if (chkCupon && divCupon) {
        divCupon.classList.toggle('hidden', !chkCupon.checked);
    }
};

window.toggleMetodosPagoDetails = function() {
    const chkTrans = document.getElementById('chkTransferencia');
    const divTrans = document.getElementById('divDetallesTransferencia');
    if (chkTrans && divTrans) {
        divTrans.classList.toggle('hidden', !chkTrans.checked);
    }

    const chkMp = document.getElementById('chkMercadoPago');
    const divMp = document.getElementById('divDetallesMercadoPago');
    if (chkMp && divMp) {
        divMp.classList.toggle('hidden', !chkMp.checked || chkMp.disabled);
    }

    const checkedCount = document.querySelectorAll('input[name="metodos_pago_arr"]:checked:not(:disabled)').length;
    const noInfoBox = document.getElementById('noPaymentMethodsInfo');
    if (noInfoBox) {
        if (checkedCount === 0) {
            noInfoBox.className = 'mt-4 text-xs p-3.5 rounded-2xl border leading-relaxed font-bold bg-amber-50 text-amber-900 border-amber-300 flex items-start gap-2.5 shadow-sm transition-all animate-pulse';
        } else {
            noInfoBox.className = 'mt-4 text-xs p-3.5 rounded-2xl border leading-relaxed font-bold bg-slate-50 text-slate-600 border-slate-200/80 flex items-start gap-2.5 transition-all';
        }
    }
};

window.updateSenaHelpText = function() {
    const inpSena = document.getElementById('configPorcentajeSena');
    const helpText = document.getElementById('senaHelpText');
    const helpBadge = document.getElementById('senaHelpBadge');
    if (!inpSena || !helpText) return;

    let val = parseInt(inpSena.value) || 50;
    if (val < 1) val = 1;
    if (val > 100) val = 100;
    inpSena.value = val;

    if (val === 100) {
        if (helpBadge) helpBadge.className = 'text-xs p-3 rounded-xl border leading-relaxed font-bold transition-all bg-emerald-50 text-emerald-800 border-emerald-200/80 flex items-start gap-2';
        helpText.innerHTML = '⚡ <strong>Pago del 100%:</strong> El cliente tendrá 1 hora para transferir el total del servicio a tu Alias y enviarte el comprobante por WhatsApp.';
    } else {
        if (helpBadge) helpBadge.className = 'text-xs p-3 rounded-xl border leading-relaxed font-bold transition-all bg-amber-50/80 text-amber-900 border-amber-200/80 flex items-start gap-2';
        helpText.innerHTML = `⏱️ <strong>Seña del ${val}% (Retención 1h):</strong> Al reservar, se le indicará abonar el ${val}% del servicio a tu Alias y compartir el comprobante por WhatsApp en menos de 1 hora.`;
    }
};

window.updateModoReservasVisibility = function(planName) {
    const plan = (planName || window.currentBusinessPlan || 'Simple').toLowerCase();
    const isPremium = plan.includes('premium') || plan.includes('completo');

    const cardCupos = document.getElementById('cardModoCupos');
    const noticeNonPremium = document.getElementById('noticeNonPremiumModoReserva');
    const containerGrid = document.getElementById('containerModoReservasGrid');
    const boxAutoRenovar = document.getElementById('boxAutoRenovarVencimiento');
    const boxAnticipacionCupos = document.getElementById('boxAnticipacionCuposAlumnos');
    const gridAnticipacion = document.getElementById('gridAnticipacionMinima');

    if (!isPremium) {
        if (cardCupos) { cardCupos.classList.add('hidden'); cardCupos.style.display = 'none'; }
        if (noticeNonPremium) { noticeNonPremium.classList.remove('hidden'); noticeNonPremium.style.display = 'flex'; }
        if (containerGrid) containerGrid.className = 'grid grid-cols-1 gap-4';
        if (boxAutoRenovar) { boxAutoRenovar.classList.add('hidden'); boxAutoRenovar.style.display = 'none'; }
        if (boxAnticipacionCupos) { boxAnticipacionCupos.classList.add('hidden'); boxAnticipacionCupos.style.display = 'none'; }
        if (gridAnticipacion) gridAnticipacion.className = 'grid grid-cols-1 gap-4';
        window.setModoReserva('libre');
    } else {
        if (cardCupos) { cardCupos.classList.remove('hidden'); cardCupos.style.display = 'flex'; }
        if (noticeNonPremium) { noticeNonPremium.classList.add('hidden'); noticeNonPremium.style.display = 'none'; }
        if (containerGrid) containerGrid.className = 'grid grid-cols-1 md:grid-cols-2 gap-4';
        if (boxAutoRenovar) { boxAutoRenovar.classList.remove('hidden'); boxAutoRenovar.style.display = ''; }
        if (boxAnticipacionCupos) { boxAnticipacionCupos.classList.remove('hidden'); boxAnticipacionCupos.style.display = ''; }
        if (gridAnticipacion) gridAnticipacion.className = 'grid grid-cols-1 md:grid-cols-2 gap-4';
    }
};

window.closeSwitchModoReservaModal = function() {
    const modal = document.getElementById('modalConfirmSwitchModoReserva');
    if (modal) modal.classList.add('hidden');
};

window.confirmSwitchModoReservaLibre = function() {
    window.closeSwitchModoReservaModal();
    window.applyModoReservaUI('libre');
    if (typeof showToast === 'function') {
        showToast('Modalidad cambiada a Reserva Libre (Público General). Recuerda presionar "Guardar Configuración".', 'info');
    }
};

window.setModoReserva = function(val, isUserAction = false) {
    const plan = (window.currentBusinessPlan || window.businessWebConfig?.plan || '').toLowerCase();
    const isPremium = plan.includes('premium') || plan.includes('completo');

    // Si el usuario intenta pasar de 'cupos_alumnos' a 'libre', mostrar modal de advertencia
    const currentVal = document.getElementById('selectModoReservas')?.value;
    if (isUserAction && val === 'libre' && currentVal === 'cupos_alumnos') {
        const modal = document.getElementById('modalConfirmSwitchModoReserva');
        if (modal) {
            modal.classList.remove('hidden');
            return;
        }
    }

    if (val === 'cupos_alumnos' && !isPremium) {
        if (isUserAction) {
            if (typeof showToast === 'function') {
                showToast('🔒 El Módulo de Cupos y Portal de Alumnos es exclusivo del Plan Premium. Podés mejorar tu plan en la sección Perfil.', 'warning');
            }
        }
        val = 'libre';
    }

    window.applyModoReservaUI(val);
};

window.applyModoReservaUI = function(val) {
    const plan = (window.currentBusinessPlan || window.businessWebConfig?.plan || '').toLowerCase();
    const isPremium = plan.includes('premium') || plan.includes('completo');

    const hiddenInput = document.getElementById('selectModoReservas');
    if (hiddenInput) hiddenInput.value = val;

    const cardLibre = document.getElementById('cardModoLibre');
    const cardCupos = document.getElementById('cardModoCupos');
    const checkLibre = document.getElementById('checkModoLibre');
    const checkCupos = document.getElementById('checkModoCupos');

    const selectSimultaneos = document.getElementById('configSimultaneos');
    const badgeSimultaneos = document.getElementById('badgeCuposSimultaneos');

    if (selectSimultaneos) {
        selectSimultaneos.disabled = false;
        selectSimultaneos.classList.remove('bg-slate-100', 'cursor-not-allowed', 'opacity-80');
    }
    if (badgeSimultaneos) badgeSimultaneos.classList.add('hidden');

    if (val === 'cupos_alumnos' && isPremium) {
        if (cardCupos) {
            cardCupos.className = 'cursor-pointer relative p-5 rounded-2xl border-2 border-orange-500 bg-orange-50/40 transition-all flex flex-col justify-between shadow-sm group';
        }
        if (cardLibre) {
            cardLibre.className = 'cursor-pointer relative p-5 rounded-2xl border-2 border-slate-200 hover:border-rose-300 bg-slate-50/50 hover:bg-rose-50/20 transition-all flex flex-col justify-between shadow-sm group';
        }
        if (checkCupos) {
            checkCupos.className = 'mt-4 flex items-center gap-1.5 text-xs font-black text-orange-600';
            checkCupos.innerHTML = '<span class="material-symbols-outlined text-[18px]">check_circle</span> Seleccionado';
        }
        if (checkLibre) {
            checkLibre.className = 'mt-4 flex items-center gap-1.5 text-xs font-bold text-slate-400';
            checkLibre.innerHTML = '<span class="material-symbols-outlined text-[18px]">radio_button_unchecked</span> Hacer clic para seleccionar';
        }
    } else {
        if (cardLibre) {
            cardLibre.className = 'cursor-pointer relative p-5 rounded-2xl border-2 border-[#D11149] bg-rose-50/40 transition-all flex flex-col justify-between shadow-sm group';
        }
        if (cardCupos) {
            cardCupos.className = 'cursor-pointer relative p-5 rounded-2xl border-2 border-slate-200 hover:border-orange-400 bg-slate-50/50 hover:bg-orange-50/30 transition-all flex flex-col justify-between shadow-sm group';
        }
        if (checkLibre) {
            checkLibre.className = 'mt-4 flex items-center gap-1.5 text-xs font-black text-[#D11149]';
            checkLibre.innerHTML = '<span class="material-symbols-outlined text-[18px]">check_circle</span> Seleccionado';
        }
        if (checkCupos) {
            checkCupos.className = 'mt-4 flex items-center gap-1.5 text-xs font-bold text-slate-400';
            checkCupos.innerHTML = '<span class="material-symbols-outlined text-[18px]">radio_button_unchecked</span> Hacer clic para seleccionar';
        }
    }
};

/* =========================================================================
   LÓGICA DE HORARIOS PERSONALIZADOS POR DÍA (LUNES A DOMINGO - FORMATO 24HS)
   ========================================================================= */
let currentHorariosDetallados = {};

const DIAS_SEMANA_MAP = [
    { key: '1', nombre: 'Lunes' },
    { key: '2', nombre: 'Martes' },
    { key: '3', nombre: 'Miércoles' },
    { key: '4', nombre: 'Jueves' },
    { key: '5', nombre: 'Viernes' },
    { key: '6', nombre: 'Sábado' },
    { key: '0', nombre: 'Domingo' }
];

function showModalHorariosErrorMsg(msg) {
    const errorBox = document.getElementById('modalHorariosErrorMsg');
    const errorText = document.getElementById('modalHorariosErrorMsgText');
    if (errorBox && errorText) {
        errorText.textContent = msg;
        errorBox.classList.remove('hidden');
        errorBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    if (typeof showToast === 'function') {
        showToast(msg, 'error');
    }
}

function clearModalHorariosErrorMsg() {
    const errorBox = document.getElementById('modalHorariosErrorMsg');
    if (errorBox) errorBox.classList.add('hidden');
}

window.validateHorariosDetalladosLive = function() {
    syncTramoInputsFromDom();
    for (const dia of DIAS_SEMANA_MAP) {
        const diaData = currentHorariosDetallados[dia.key];
        if (diaData && diaData.activo !== false && diaData.tramos && diaData.tramos.length > 0) {
            for (let i = 0; i < diaData.tramos.length; i++) {
                const t = diaData.tramos[i];
                if (t.inicio && t.fin && t.inicio >= t.fin) {
                    showModalHorariosErrorMsg(`En ${dia.nombre} (Tramo ${i + 1}): La hora de inicio (${t.inicio}) debe ser anterior a la hora de fin (${t.fin}).`);
                    return false;
                }
            }

            const tramosOrdenados = [...diaData.tramos].sort((a, b) => (a.inicio || '').localeCompare(b.inicio || ''));
            for (let i = 0; i < tramosOrdenados.length - 1; i++) {
                const actual = tramosOrdenados[i];
                const siguiente = tramosOrdenados[i + 1];
                if (actual.fin && siguiente.inicio && actual.fin > siguiente.inicio) {
                    showModalHorariosErrorMsg(`Superposición en ${dia.nombre}: El tramo de ${actual.inicio} a ${actual.fin} se cruza con el de ${siguiente.inicio} a ${siguiente.fin}.`);
                    return false;
                }
            }
        }
    }
    clearModalHorariosErrorMsg();
    return true;
};

window.openHorariosDetalladosModal = function() {
    clearModalHorariosErrorMsg();
    const rawVal = document.getElementById('horariosDetalladosJsonInput')?.value || '{}';
    try {
        const parsed = JSON.parse(rawVal);
        currentHorariosDetallados = typeof window.normalizeHorariosDetalladosKeys === 'function'
            ? window.normalizeHorariosDetalladosKeys(parsed)
            : parsed;
    } catch(e) {
        currentHorariosDetallados = {};
    }

    renderDiasHorariosContainer();

    const modal = document.getElementById('modalHorariosDetallados');
    if (modal) modal.classList.remove('hidden');
};

window.closeHorariosDetalladosModal = function() {
    clearModalHorariosErrorMsg();
    const modal = document.getElementById('modalHorariosDetallados');
    if (modal) modal.classList.add('hidden');
};

function renderDiasHorariosContainer() {
    const container = document.getElementById('diasHorariosContainer');
    if (!container) return;

    const defaultApertura = document.getElementById('configHoraApertura')?.value || '09:00';
    const defaultCierre = document.getElementById('configHoraCierre')?.value || '18:00';

    container.innerHTML = '';

    DIAS_SEMANA_MAP.forEach(dia => {
        const diaData = currentHorariosDetallados[dia.key] || { activo: true, tramos: [{ inicio: defaultApertura, fin: defaultCierre }] };
        const activo = diaData.activo !== false;
        const tramos = (diaData.tramos && diaData.tramos.length > 0) ? diaData.tramos : [{ inicio: defaultApertura, fin: defaultCierre }];

        let tramosHtml = '';
        tramos.forEach((t, idx) => {
            tramosHtml += `
                <div class="flex flex-wrap items-center justify-center gap-2 bg-slate-50 p-2.5 rounded-2xl border border-slate-200/80">
                    <span class="text-xs font-extrabold text-slate-500 shrink-0 min-w-[65px] text-center">Tramo ${idx + 1}:</span>
                    <input type="time" value="${t.inicio || '09:00'}" data-day="${dia.key}" data-idx="${idx}" data-field="inicio" onchange="validateHorariosDetalladosLive()" class="tramo-input w-24 sm:w-28 text-center bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs sm:text-sm font-bold text-slate-800 focus:ring-2 focus:ring-purple-500 outline-none" title="Formato 24hs: 10:00 vs 22:00">
                    <span class="text-xs font-bold text-slate-400">a</span>
                    <input type="time" value="${t.fin || '18:00'}" data-day="${dia.key}" data-idx="${idx}" data-field="fin" onchange="validateHorariosDetalladosLive()" class="tramo-input w-24 sm:w-28 text-center bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs sm:text-sm font-bold text-slate-800 focus:ring-2 focus:ring-purple-500 outline-none" title="Formato 24hs: 12:00 vs 20:00">
                    ${tramos.length > 1 ? `
                        <button type="button" onclick="removeTramoHorario('${dia.key}', ${idx})" class="text-red-400 hover:text-red-600 p-1.5 rounded-xl hover:bg-red-50 transition-colors ml-auto sm:ml-2 flex items-center justify-center" title="Eliminar tramo">
                            <span class="material-symbols-outlined text-[18px]">delete</span>
                        </button>
                    ` : ''}
                </div>
            `;
        });

        container.innerHTML += `
            <div class="p-4 rounded-2xl border ${activo ? 'border-slate-200 bg-white' : 'border-slate-200/60 bg-slate-50/50'} transition-all">
                <div class="flex items-center justify-between gap-3 mb-3">
                    <div class="flex items-center gap-2.5">
                        <input type="checkbox" id="checkDia_${dia.key}" ${activo ? 'checked' : ''} onchange="toggleDiaActivo('${dia.key}', this.checked)" class="w-5 h-5 text-purple-600 focus:ring-purple-500 rounded border-slate-300 cursor-pointer">
                        <label for="checkDia_${dia.key}" class="font-extrabold text-sm sm:text-base text-slate-800 cursor-pointer">${dia.nombre}</label>
                        <span class="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full ${activo ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-slate-200 text-slate-500'}">
                            ${activo ? 'Abierto' : 'Cerrado'}
                        </span>
                    </div>

                    ${activo ? `
                        <button type="button" onclick="addTramoHorario('${dia.key}')" class="text-xs font-extrabold text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 px-3 py-1.5 rounded-xl transition-all flex items-center gap-1 shadow-xs">
                            <span class="material-symbols-outlined text-[16px]">add_circle</span>
                            <span>Agregar Tramo (+)</span>
                        </button>
                    ` : ''}
                </div>

                ${activo ? `
                    <div class="flex flex-col gap-2">
                        ${tramosHtml}
                    </div>
                ` : '<p class="text-xs text-slate-400 font-medium italic">Este día permanecerá cerrado (Sin atención).</p>'}
            </div>
        `;
    });
}

function syncTramoInputsFromDom() {
    const tramoInputs = document.querySelectorAll('#diasHorariosContainer .tramo-input');
    tramoInputs.forEach(inp => {
        const day = inp.dataset.day;
        const idx = parseInt(inp.dataset.idx);
        const field = inp.dataset.field;
        if (day && !isNaN(idx) && field) {
            if (!currentHorariosDetallados[day]) {
                currentHorariosDetallados[day] = { activo: true, tramos: [] };
            }
            if (!currentHorariosDetallados[day].tramos[idx]) {
                currentHorariosDetallados[day].tramos[idx] = { inicio: '09:00', fin: '18:00' };
            }
            currentHorariosDetallados[day].tramos[idx][field] = inp.value;
        }
    });
}

window.toggleDiaActivo = function(dayKey, isChecked) {
    syncTramoInputsFromDom();
    if (!currentHorariosDetallados[dayKey]) {
        const defaultApertura = document.getElementById('configHoraApertura')?.value || '09:00';
        const defaultCierre = document.getElementById('configHoraCierre')?.value || '18:00';
        currentHorariosDetallados[dayKey] = { activo: isChecked, tramos: [{ inicio: defaultApertura, fin: defaultCierre }] };
    } else {
        currentHorariosDetallados[dayKey].activo = isChecked;
    }
    renderDiasHorariosContainer();
    validateHorariosDetalladosLive();
};

window.addTramoHorario = function(dayKey) {
    syncTramoInputsFromDom();
    if (!currentHorariosDetallados[dayKey]) {
        currentHorariosDetallados[dayKey] = { activo: true, tramos: [] };
    }
    if (!currentHorariosDetallados[dayKey].tramos) {
        currentHorariosDetallados[dayKey].tramos = [];
    }

    const tramosExistentes = currentHorariosDetallados[dayKey].tramos;

    if (tramosExistentes.length === 0) {
        tramosExistentes.push({ inicio: '09:00', fin: '18:00' });
    } else if (tramosExistentes.length === 1) {
        const t1 = tramosExistentes[0];
        const [hStart] = (t1.inicio || '09:00').split(':').map(Number);
        const [hEnd] = (t1.fin || '18:00').split(':').map(Number);

        if (hEnd - hStart >= 6 && hEnd > 14) {
            const originalEnd = t1.fin || '18:00';
            t1.fin = '13:00';
            const afternoonStart = '16:00';
            const afternoonEnd = (originalEnd > afternoonStart) ? originalEnd : '20:00';
            tramosExistentes.push({ inicio: afternoonStart, fin: afternoonEnd });
        } else {
            let lastFin = t1.fin || '13:00';
            let [h, m] = lastFin.split(':').map(Number);
            let nextStartH = Math.min(22, h + 1);
            let nextEndH = Math.min(23, nextStartH + 4);
            if (nextStartH >= nextEndH) nextStartH = Math.max(0, nextEndH - 1);
            tramosExistentes.push({
                inicio: `${String(nextStartH).padStart(2, '0')}:${String(m || 0).padStart(2, '0')}`,
                fin: `${String(nextEndH).padStart(2, '0')}:${String(m || 0).padStart(2, '0')}`
            });
        }
    } else {
        const lastTramo = tramosExistentes[tramosExistentes.length - 1];
        let lastFin = lastTramo.fin || '18:00';
        let [h, m] = lastFin.split(':').map(Number);
        let nextStartH = Math.min(22, h + 1);
        let nextEndH = Math.min(23, nextStartH + 4);
        if (nextStartH >= nextEndH) nextStartH = Math.max(0, nextEndH - 1);
        tramosExistentes.push({
            inicio: `${String(nextStartH).padStart(2, '0')}:${String(m || 0).padStart(2, '0')}`,
            fin: `${String(nextEndH).padStart(2, '0')}:${String(m || 0).padStart(2, '0')}`
        });
    }

    renderDiasHorariosContainer();
    validateHorariosDetalladosLive();
};

window.removeTramoHorario = function(dayKey, idx) {
    syncTramoInputsFromDom();
    if (currentHorariosDetallados[dayKey] && currentHorariosDetallados[dayKey].tramos) {
        currentHorariosDetallados[dayKey].tramos.splice(idx, 1);
        renderDiasHorariosContainer();
        validateHorariosDetalladosLive();
    }
};

window.computeSharedHoursFromHorarios = function(dataJsonOrObj) {
    if (!dataJsonOrObj) return { hasCustom: false, isUniform: false, apertura: '', cierre: '', descansoInicio: '', descansoFin: '' };
    let data = dataJsonOrObj;
    if (typeof data === 'string') {
        try {
            data = JSON.parse(dataJsonOrObj);
        } catch(e) {
            return { hasCustom: false, isUniform: false, apertura: '', cierre: '', descansoInicio: '', descansoFin: '' };
        }
    }
    if (!data || typeof data !== 'object') return { hasCustom: false, isUniform: false, apertura: '', cierre: '', descansoInicio: '', descansoFin: '' };

    if (typeof window.normalizeHorariosDetalladosKeys === 'function') {
        data = window.normalizeHorariosDetalladosKeys(data);
    }

    const keys = Object.keys(data);
    if (keys.length === 0) return { hasCustom: false, isUniform: false, apertura: '', cierre: '', descansoInicio: '', descansoFin: '' };

    const activeDaysData = [];
    DIAS_SEMANA_MAP.forEach(dia => {
        const diaData = data[dia.key];
        if (diaData && diaData.activo !== false) {
            activeDaysData.push(diaData);
        }
    });

    // Si no hay ningún día activo personalizado
    if (activeDaysData.length === 0) {
        return { hasCustom: true, isUniform: false, apertura: '', cierre: '', descansoInicio: '', descansoFin: '' };
    }

    let sharedApertura = null;
    let sharedCierre = null;
    let sharedDescansoInicio = null;
    let sharedDescansoFin = null;
    let expectedTramosCount = null;
    let isUniform = true;

    for (let i = 0; i < activeDaysData.length; i++) {
        const dia = activeDaysData[i];
        const tramos = Array.isArray(dia.tramos) ? dia.tramos : [];
        
        if (expectedTramosCount === null) {
            expectedTramosCount = tramos.length;
            if (expectedTramosCount !== 1 && expectedTramosCount !== 2) {
                isUniform = false;
                break;
            }
        } else if (tramos.length !== expectedTramosCount) {
            isUniform = false;
            break;
        }

        if (expectedTramosCount === 1) {
            const t1 = tramos[0];
            const ap = (t1.inicio || '').trim();
            const ci = (t1.fin || '').trim();
            if (!ap || !ci) { isUniform = false; break; }
            if (sharedApertura === null && sharedCierre === null) {
                sharedApertura = ap;
                sharedCierre = ci;
                sharedDescansoInicio = '';
                sharedDescansoFin = '';
            } else if (sharedApertura !== ap || sharedCierre !== ci) {
                isUniform = false;
                break;
            }
        } else if (expectedTramosCount === 2) {
            const t1 = tramos[0];
            const t2 = tramos[1];
            const ap = (t1.inicio || '').trim();
            const dInicio = (t1.fin || '').trim();
            const dFin = (t2.inicio || '').trim();
            const ci = (t2.fin || '').trim();

            if (!ap || !dInicio || !dFin || !ci) { isUniform = false; break; }
            if (sharedApertura === null) {
                sharedApertura = ap;
                sharedDescansoInicio = dInicio;
                sharedDescansoFin = dFin;
                sharedCierre = ci;
            } else if (sharedApertura !== ap || sharedDescansoInicio !== dInicio || sharedDescansoFin !== dFin || sharedCierre !== ci) {
                isUniform = false;
                break;
            }
        }
    }

    if (isUniform && sharedApertura && sharedCierre) {
        return {
            hasCustom: true,
            isUniform: true,
            apertura: sharedApertura,
            cierre: sharedCierre,
            descansoInicio: sharedDescansoInicio || '',
            descansoFin: sharedDescansoFin || ''
        };
    }

    return { hasCustom: true, isUniform: false, apertura: '', cierre: '', descansoInicio: '', descansoFin: '' };
};

window.validateGeneralHoursLive = function() {
    const inpAp = document.getElementById('configHoraApertura');
    const inpCi = document.getElementById('configHoraCierre');
    const inpDi = document.getElementById('configHoraDescansoInicio');
    const inpDf = document.getElementById('configHoraDescansoFin');
    const errFranja = document.getElementById('errorFranjaPrincipalHorarios');
    const errDescanso = document.getElementById('errorDescansoHorarios');

    const ap = (inpAp?.value || '').trim();
    const ci = (inpCi?.value || '').trim();
    const di = (inpDi?.value || '').trim();
    const df = (inpDf?.value || '').trim();

    let franjaErrorMsg = '';
    if ((ap && !ci) || (!ap && ci)) {
        franjaErrorMsg = 'Completá tanto la hora de apertura como la hora de cierre.';
    } else if (ap && ci && ap >= ci) {
        franjaErrorMsg = `Intervalo inválido: la hora de apertura (${ap}) debe ser anterior a la hora de cierre (${ci}).`;
    }

    if (errFranja) {
        if (franjaErrorMsg) {
            errFranja.innerHTML = `<span class="material-symbols-outlined text-[16px] shrink-0 mt-0.5">error</span><span>${franjaErrorMsg}</span>`;
            errFranja.classList.remove('hidden');
        } else {
            errFranja.innerHTML = '';
            errFranja.classList.add('hidden');
        }
    }
    [inpAp, inpCi].forEach(el => {
        if (!el) return;
        el.classList.toggle('border-red-400', !!franjaErrorMsg);
        el.classList.toggle('bg-red-50/40', !!franjaErrorMsg);
    });

    let descansoErrorMsg = '';
    if ((di && !df) || (!di && df)) {
        descansoErrorMsg = 'Completá tanto el inicio como el fin del descanso, o usá "Limpiar" para horario corrido.';
    } else if (di && df) {
        if (di >= df) {
            descansoErrorMsg = `Intervalo de descanso inválido: el inicio (${di}) debe ser anterior al fin (${df}).`;
        } else if (ap && ci && ap < ci && (di <= ap || df >= ci)) {
            descansoErrorMsg = `El descanso (${di} a ${df}) está mal configurado: debe ubicarse dentro de la franja de atención (${ap} a ${ci}).`;
        }
    }

    if (errDescanso) {
        if (descansoErrorMsg) {
            errDescanso.innerHTML = `<span class="material-symbols-outlined text-[16px] shrink-0 mt-0.5">warning</span><span>${descansoErrorMsg}</span>`;
            errDescanso.classList.remove('hidden');
        } else {
            errDescanso.innerHTML = '';
            errDescanso.classList.add('hidden');
        }
    }
    [inpDi, inpDf].forEach(el => {
        if (!el) return;
        el.classList.toggle('border-red-400', !!descansoErrorMsg);
        el.classList.toggle('bg-red-50/40', !!descansoErrorMsg);
    });

    return {
        valid: !franjaErrorMsg && !descansoErrorMsg,
        errorMsg: franjaErrorMsg || descansoErrorMsg || ''
    };
};

window.handleGeneralHoursChange = function() {
    if (typeof window.validateGeneralHoursLive === 'function') {
        window.validateGeneralHoursLive();
    }
    const inpAp = document.getElementById('configHoraApertura');
    const inpCi = document.getElementById('configHoraCierre');
    const inpDi = document.getElementById('configHoraDescansoInicio');
    const inpDf = document.getElementById('configHoraDescansoFin');

    let newApertura = inpAp?.value || '';
    let newCierre = inpCi?.value || '';
    let newDescansoInicio = inpDi?.value || '';
    let newDescansoFin = inpDf?.value || '';

    // Si todos los inputs están vacíos, no propagamos cambios
    if (!newApertura && !newCierre && !newDescansoInicio && !newDescansoFin) return;

    if (!newApertura) newApertura = '09:00';
    if (!newCierre) newCierre = '18:00';

    const rawVal = document.getElementById('horariosDetalladosJsonInput')?.value || '{}';
    try {
        if (!currentHorariosDetallados || Object.keys(currentHorariosDetallados).length === 0) {
            currentHorariosDetallados = JSON.parse(rawVal);
        }
    } catch(e) {
        currentHorariosDetallados = {};
    }

    const hasDescansoCompleto = Boolean(newDescansoInicio && newDescansoFin);
    const isDescansoValido = hasDescansoCompleto && 
        (newApertura < newDescansoInicio) && 
        (newDescansoInicio < newDescansoFin) && 
        (newDescansoFin < newCierre);

    const isDescansoCompletamenteVacio = (!newDescansoInicio && !newDescansoFin);

    const keys = Object.keys(currentHorariosDetallados);
    if (keys.length > 0) {
        DIAS_SEMANA_MAP.forEach(dia => {
            const diaData = currentHorariosDetallados[dia.key];
            if (diaData && diaData.activo !== false) {
                if (hasDescansoCompleto && isDescansoValido) {
                    diaData.tramos = [
                        { inicio: newApertura, fin: newDescansoInicio },
                        { inicio: newDescansoFin, fin: newCierre }
                    ];
                } else if (isDescansoCompletamenteVacio) {
                    diaData.tramos = [
                        { inicio: newApertura, fin: newCierre }
                    ];
                } else {
                    if (!Array.isArray(diaData.tramos) || diaData.tramos.length === 0) {
                        diaData.tramos = [{ inicio: newApertura, fin: newCierre }];
                    } else if (diaData.tramos.length === 1) {
                        if (newApertura) diaData.tramos[0].inicio = newApertura;
                        if (newCierre) diaData.tramos[0].fin = newCierre;
                    } else if (diaData.tramos.length === 2 && !hasDescansoCompleto) {
                        if (newApertura) diaData.tramos[0].inicio = newApertura;
                        if (newCierre) diaData.tramos[1].fin = newCierre;
                    }
                }
            }
        });

        const jsonStr = JSON.stringify(currentHorariosDetallados);
        const hiddenInp = document.getElementById('horariosDetalladosJsonInput');
        if (hiddenInp) hiddenInp.value = jsonStr;

        if (typeof window.renderHorariosDetalladosResumen === 'function') {
            window.renderHorariosDetalladosResumen(true);
        }
    }
};

window.renderHorariosDetalladosResumen = function(skipSyncInputs = false) {
    const hiddenInp = document.getElementById('horariosDetalladosJsonInput');
    const container = document.getElementById('horariosDetalladosResumenContainer');
    if (!hiddenInp || !container) return;

    let data = {};
    try {
        data = JSON.parse(hiddenInp.value || '{}');
    } catch(e) {
        data = {};
    }

    if (typeof window.normalizeHorariosDetalladosKeys === 'function') {
        data = window.normalizeHorariosDetalladosKeys(data);
    }

    const dayKeys = Object.keys(data);
    if (dayKeys.length === 0) {
        container.classList.add('hidden');
        return;
    }

    let hasCustom = false;
    let summaryCardsHtml = '';
    const activeDaysArr = [];

    DIAS_SEMANA_MAP.forEach(dia => {
        const diaData = data[dia.key];
        if (diaData) {
            hasCustom = true;
            const activo = diaData.activo !== false;
            if (activo) activeDaysArr.push(dia.key);

            let tramosItemsHtml = '';
            if (activo && diaData.tramos && diaData.tramos.length > 0) {
                tramosItemsHtml = diaData.tramos.map((t, idx) => `
                    <div class="inline-flex items-center gap-1.5 text-xs text-purple-950 font-bold bg-purple-50/90 px-3 py-1.5 rounded-xl border border-purple-200/80 shadow-2xs">
                        <span class="text-[11px] font-extrabold text-purple-600 shrink-0">Tramo ${idx + 1}:</span>
                        <span class="font-extrabold text-slate-800 whitespace-nowrap">${t.inicio || '09:00'} - ${t.fin || '18:00'} hs</span>
                    </div>
                `).join('');
            } else if (activo) {
                tramosItemsHtml = `<div class="inline-flex items-center text-xs text-emerald-700 font-bold bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-200/80">Abierto (Horario general)</div>`;
            }

            summaryCardsHtml += `
                <div class="p-3.5 bg-white rounded-2xl border border-purple-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3 hover:border-purple-300 transition-all w-full">
                    <div class="flex items-center gap-3 shrink-0 min-w-[150px]">
                        <span class="w-3 h-3 rounded-full ${activo ? 'bg-emerald-500 shadow-xs' : 'bg-slate-300'}"></span>
                        <strong class="text-sm text-slate-900 font-extrabold">${dia.nombre}</strong>
                        <span class="text-[10px] font-black uppercase px-2 py-0.5 rounded-md ${activo ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60' : 'bg-slate-100 text-slate-400 border border-slate-200'}">
                            ${activo ? 'Abierto' : 'Cerrado'}
                        </span>
                    </div>
                    
                    <div class="flex-1 w-full">
                        ${activo ? `
                            <div class="flex flex-wrap items-center gap-2">
                                ${tramosItemsHtml}
                            </div>
                        ` : `
                            <span class="text-xs text-slate-400 font-medium italic">Cerrado (Sin atención)</span>
                        `}
                    </div>
                </div>
            `;
        }
    });

    if (!hasCustom) {
        container.classList.add('hidden');
        return;
    }

    container.innerHTML = `
        <div class="flex items-center justify-between gap-3 mb-3">
            <div class="flex items-center gap-2">
                <span class="material-symbols-outlined text-purple-600 text-[20px]">tune</span>
                <strong class="text-xs sm:text-sm font-extrabold text-purple-950">Horarios Personalizados Configurados (Lunes a Domingo)</strong>
            </div>
            <span class="text-[10px] font-black uppercase bg-purple-600 text-white px-2.5 py-1 rounded-full shadow-xs">Activos</span>
        </div>
        <div class="flex flex-col gap-2.5 w-full">
            ${summaryCardsHtml}
        </div>
    `;
    container.classList.remove('hidden');

    // Sincronizar checkboxes de días laborables en la pantalla principal
    if (activeDaysArr.length > 0) {
        document.querySelectorAll('input[name="dias_trabajo"]').forEach(cb => {
            cb.checked = activeDaysArr.includes(cb.value);
        });
    }

    // Generalización automática de horarios en inputs de Hora Apertura, Cierre y Descanso
    if (!skipSyncInputs) {
        const sharedHours = window.computeSharedHoursFromHorarios(data);
        const inpApertura = document.getElementById('configHoraApertura');
        const inpCierre = document.getElementById('configHoraCierre');
        const inpDescansoInicio = document.getElementById('configHoraDescansoInicio');
        const inpDescansoFin = document.getElementById('configHoraDescansoFin');

        if (sharedHours.hasCustom) {
            if (sharedHours.isUniform) {
                if (inpApertura) inpApertura.value = sharedHours.apertura;
                if (inpCierre) inpCierre.value = sharedHours.cierre;
                if (inpDescansoInicio) inpDescansoInicio.value = sharedHours.descansoInicio || '';
                if (inpDescansoFin) inpDescansoFin.value = sharedHours.descansoFin || '';
            } else {
                if (inpApertura) inpApertura.value = '';
                if (inpCierre) inpCierre.value = '';
                if (inpDescansoInicio) inpDescansoInicio.value = '';
                if (inpDescansoFin) inpDescansoFin.value = '';
            }
        }
    }
};

window.saveHorariosDetalladosModal = function() {
    // Validar en tiempo real antes de procesar guardado
    const isValid = window.validateHorariosDetalladosLive();
    if (!isValid) return;

    const jsonStr = JSON.stringify(currentHorariosDetallados);
    const hiddenInp = document.getElementById('horariosDetalladosJsonInput');
    if (hiddenInp) hiddenInp.value = jsonStr;

    if (typeof window.renderHorariosDetalladosResumen === 'function') {
        window.renderHorariosDetalladosResumen(false);
    }

    if (typeof showToast === 'function') showToast('Horarios personalizados validados y listos para guardar.', 'success');
    closeHorariosDetalladosModal();
};

function handleCalendarConfigSubmit(e) {
    e.preventDefault();
    if (typeof window.validateGeneralHoursLive === 'function') {
        const resVal = window.validateGeneralHoursLive();
        if (!resVal.valid) {
            if (typeof showToast === 'function') showToast(resVal.errorMsg || 'Revisá los intervalos de horarios configurados.', 'error');
            const targetErr = document.querySelector('#errorFranjaPrincipalHorarios:not(.hidden), #errorDescansoHorarios:not(.hidden)');
            if (targetErr) targetErr.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
        }
    }
    const form = e.target;
    const submitBtns = document.querySelectorAll('button[type="submit"][form="calendarConfigForm"], #calendarConfigForm button[type="submit"]');
    submitBtns.forEach(btn => {
        btn.disabled = true;
        btn.dataset.origText = btn.innerHTML;
        btn.innerHTML = '<span class="material-symbols-outlined animate-spin text-[18px]">refresh</span> Guardando...';
    });

    // Recolectar días de trabajo (de checkboxes si existen, o computando desde horarios personalizados)
    const diasCheckboxes = form.querySelectorAll('input[name="dias_trabajo"]:checked');
    let diasTrabajo = Array.from(diasCheckboxes).map(cb => cb.value).join(',');
    if (diasCheckboxes.length === 0) {
        const hJsonStr = form.querySelector('#horariosDetalladosJsonInput')?.value || '{}';
        try {
            const hObj = JSON.parse(hJsonStr);
            const numMap = { lun: '1', mar: '2', mie: '3', jue: '4', vie: '5', sab: '6', dom: '0' };
            const activeDays = [];
            for (const k in numMap) {
                if (hObj[k] && hObj[k].activo !== false) {
                    activeDays.push(numMap[k]);
                }
            }
            if (activeDays.length > 0) diasTrabajo = activeDays.join(',');
            else diasTrabajo = window.businessWebConfig?.dias_trabajo || '1,2,3,4,5,6';
        } catch(e) {
            diasTrabajo = window.businessWebConfig?.dias_trabajo || '1,2,3,4,5,6';
        }
    }

    // Recolectar tipo de calendario (radio)
    const tipoCalendarioRadio = form.querySelector('input[name="tipo_calendario"]:checked');
    const tipoCalendario = tipoCalendarioRadio ? tipoCalendarioRadio.value : 'clasico';

    // Recolectar intervalo, manejando el caso "custom"
    let intervalo = form.querySelector('#configIntervalo')?.value;
    if (intervalo === 'custom') {
        intervalo = form.querySelector('#inputIntervaloCustom')?.value || 30;
    }
    let rawTiempoEntre = form.querySelector('#configTiempoEntreTurnos')?.value || '0';
    let tiempoEntreTurnos = (rawTiempoEntre === 'custom')
        ? Math.max(0, parseInt(form.querySelector('#inputTiempoEntreTurnosCustom')?.value, 10) || 0)
        : Math.max(0, parseInt(rawTiempoEntre, 10) || 0);
    if (false) {
    }

    // Recolectar métodos de pago (excluyendo deshabilitados)
    const metodosArr = Array.from(form.querySelectorAll('input[name="metodos_pago_arr"]:checked:not(:disabled)')).map(cb => cb.value);
    if (metodosArr.length === 0) {
        metodosArr.push('efectivo'); // Si no selecciona nada, por defecto se entiende pago presencial en el local
    }
    const metodosStr = metodosArr.join(',');
    if (form.querySelector('#configMetodosPago')) form.querySelector('#configMetodosPago').value = metodosStr;

    let datosTrans = form.querySelector('#configDatosTransferencia')?.value || '';
    if (window.isDemoAccount) {
        datosTrans = window.businessWebConfig?.datos_transferencia || '';
    }

    const payload = {
        color_primario: form.querySelector('#configColorPrimario')?.value,
        color_secundario: form.querySelector('#configColorSecundario')?.value,
        hora_apertura: form.querySelector('#configHoraApertura')?.value,
        hora_cierre: form.querySelector('#configHoraCierre')?.value,
        hora_descanso_inicio: form.querySelector('#configHoraDescansoInicio')?.value,
        hora_descanso_fin: form.querySelector('#configHoraDescansoFin')?.value,
        dias_trabajo: diasTrabajo,
        turnos_simultaneos: form.querySelector('#configSimultaneos')?.value,
        confirmacion_automatica: form.querySelector('#configConfirmacionAutomatica')?.value,
        anticipacion_turno_min: form.querySelector('#configAnticipacionMin')?.value,
        anticipacion_cupos_min: form.querySelector('#configAnticipacionCuposMin')?.value,
        intervalo_turnos: intervalo || 'servicio',
        tiempo_entre_turnos: tiempoEntreTurnos,
        tipo_calendario: tipoCalendario,
        usar_fondo_degrade: form.querySelector('#configFondoDegrade')?.checked ? 1 : 0,
        notificaciones_email: form.querySelector('#notificacionesEmail')?.checked ? 1 : 0,
        modo_reservas: form.querySelector('#selectModoReservas')?.value || 'libre',
        auto_renovar_vencimiento: form.querySelector('#configAutoRenovarVencimiento')?.value || 'si',
        limite_eliminacion_dias: form.querySelector('#configLimiteEliminacion')?.value || 0,
        horarios_detallados_json: form.querySelector('#horariosDetalladosJsonInput')?.value || '{}',
        metodos_pago: metodosStr,
        datos_transferencia: datosTrans,
        porcentaje_sena: form.querySelector('#configPorcentajeSena')?.value || 50,
        reserva_sena_1h: form.querySelector('#chkReservaSena1h')?.checked ? 1 : 0,
        whatsapp_comprobante: form.querySelector('#configWhatsappComprobante')?.value || '',
        enviar_msj_automaticos: form.querySelector('#chkEnviarMsjAutomaticos')?.checked ? 1 : 0,
        usar_cupones_descuento: form.querySelector('#chkUsarCuponesDescuento')?.checked ? 1 : 0,
        permitir_acumular_cupones: form.querySelector('#chkPermitirAcumularCupones')?.checked ? 1 : 0,
        email_resumen_diario: form.querySelector('#chkEmailResumenDiario')?.checked ? 1 : 0,
        email_recordatorio_anticipacion: parseInt(form.querySelector('#configEmailRecordatorioAnticipacion')?.value ?? 2),
        email_notif_inmediata: form.querySelector('#chkEmailNotifInmediata')?.checked ? 1 : 0,
        email_listado_clases: form.querySelector('#chkEmailListadoClases')?.checked ? 1 : 0,
        email_listado_clases_min: parseInt(form.querySelector('#configEmailListadoClasesMin')?.value ?? 30, 10) || 30,
        cupon_descuento_pct: Math.max(1, Math.min(100, parseInt(form.querySelector('#configCuponDescuentoPct')?.value) || 10)),
        cupon_duracion_horas: parseInt(form.querySelector('#configCuponDuracionHoras')?.value) || 24,
        dias_retorno_clientes: parseInt(form.querySelector('#configDiasRetornoClientes')?.value) || 30,
        primer_dia_semana: form.querySelector('#configPrimerDiaSemana')?.value ?? 1
    };

    fetch('backend/guardar_web.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    })
    .then(res => res.json())
    .then(data => {
        if (data.success) {
            const successMsg = data.mensaje || (window.isProfessionalUser ? 'Horarios de tu agenda guardados con éxito.' : 'Configuración del calendario guardada con éxito.');
            if (typeof showToast === 'function') showToast(successMsg, 'success');
            // Actualizar la configuración global para que otros scripts la usen
            window.businessWebConfig = { ...window.businessWebConfig, ...payload };
            if (payload.usar_fondo_degrade) {
                document.body.setAttribute('data-degrade', '1');
                document.body.classList.add('calendar-degrade-active');
            } else {
                document.body.removeAttribute('data-degrade');
                document.body.classList.remove('calendar-degrade-active');
            }
        } else {
            if (typeof showToast === 'function') showToast(data.error || 'Error al guardar la configuración.', 'error');
        }
    })
    .catch(err => {
        console.error('Error:', err);
        if (typeof showToast === 'function') showToast('Error de conexión al guardar.', 'error');
    })
    .finally(() => {
        submitBtns.forEach(btn => {
            btn.disabled = false;
            if (btn.dataset.origText) btn.innerHTML = btn.dataset.origText;
        });
    });
}

// ==========================================
// GESTOR DE CUPONES ADMINISTRABLES
// ==========================================
window.cargarCuponesNegocio = function() {
    const container = document.getElementById('listaCuponesContainer');
    if (!container) return;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);

    fetch('backend/cupones_negocio.php', { signal: controller.signal })
    .then(res => res.json())
    .then(data => {
        clearTimeout(timeoutId);
        if (!data || !data.success || !data.cupones || data.cupones.length === 0) {
            container.innerHTML = `
                <div class="p-6 text-center text-slate-400 text-xs">
                    <span class="material-symbols-outlined text-3xl mb-1 text-slate-300 block">confirmation_number</span>
                    Aún no tienes cupones creados. Haz clic en "Crear Cupón" para comenzar.
                </div>
            `;
            return;
        }

        const now = new Date();

        let html = `
            <div class="overflow-x-auto">
                <table class="w-full text-left border-collapse text-xs">
                    <thead>
                        <tr class="bg-slate-50 border-b border-slate-200 text-slate-500 font-extrabold uppercase text-[10px] tracking-wider">
                            <th class="py-2.5 px-3">Cupón / Nombre</th>
                            <th class="py-2.5 px-3">Código</th>
                            <th class="py-2.5 px-3 text-center">Descuento</th>
                            <th class="py-2.5 px-3">Fecha Máxima</th>
                            <th class="py-2.5 px-3 text-center">Usos</th>
                            <th class="py-2.5 px-3 text-center">Estado</th>
                            <th class="py-2.5 px-3 text-right">Acciones</th>
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100">
        `;

        data.cupones.forEach(c => {
            const expDate = c.fecha_expiracion ? new Date(c.fecha_expiracion.replace(/-/g, '/')) : null;
            const isExpired = expDate && expDate < now;
            const isUnlimited = !c.usos_maximos || parseInt(c.usos_maximos) === 0;
            const usosMax = isUnlimited ? 0 : parseInt(c.usos_maximos);
            const usosAct = parseInt(c.usos_actuales) || 0;
            const isUsadoTotal = !isUnlimited && usosAct >= usosMax;

            let estadoBadge = '';
            if (isExpired) {
                estadoBadge = '<span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-700">Vencido</span>';
            } else if (isUsadoTotal) {
                estadoBadge = '<span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-slate-100 text-slate-600">Agotado</span>';
            } else if (parseInt(c.activo) === 1) {
                estadoBadge = '<span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-700">Activo</span>';
            } else {
                estadoBadge = '<span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-700">Pausado</span>';
            }

            const formatExp = c.fecha_expiracion ? c.fecha_expiracion.split(' ')[0].split('-').reverse().join('/') : 'Sin límite';

            const isAcumulable = parseInt(c.es_acumulable) === 1;
            const acumTag = isAcumulable ? '<span class="ml-1.5 px-1.5 py-0.5 rounded text-[9px] font-black bg-purple-100 text-purple-700">Acumulable</span>' : '';

            // Etiquetas de asignación (Profesional / Servicio)
            let asignacionTags = '';
            if (c.profesional_asignado) {
                asignacionTags += `<span class="px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">Prof: ${c.profesional_asignado}</span>`;
            }
            if (c.servicio_nombre) {
                asignacionTags += `<span class="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-50 text-amber-700 border border-amber-200">Serv: ${c.servicio_nombre}</span>`;
            }
            if (!c.profesional_asignado && !c.servicio_nombre) {
                asignacionTags += `<span class="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-100 text-slate-600">Todo el negocio</span>`;
            }

            html += `
                <tr class="hover:bg-slate-50/70 transition-colors">
                    <td class="py-2.5 px-3">
                        <div class="font-extrabold text-slate-900">${c.nombre || 'Cupón ' + c.porcentaje_descuento + '%'} ${acumTag}</div>
                        <div class="flex flex-wrap items-center gap-1 mt-1">${asignacionTags}</div>
                    </td>
                    <td class="py-2.5 px-3"><span class="font-black tracking-wider text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200">${c.codigo}</span></td>
                    <td class="py-2.5 px-3 text-center font-black text-emerald-600">${c.porcentaje_descuento}% OFF</td>
                    <td class="py-2.5 px-3 text-slate-600">${formatExp}</td>
                    <td class="py-2.5 px-3 text-center text-slate-600 font-bold">${usosAct} / ${isUnlimited ? '<span class="text-purple-600">∞ Ilimitado</span>' : usosMax}</td>
                    <td class="py-2.5 px-3 text-center">${estadoBadge}</td>
                    <td class="py-2.5 px-3 text-right">
                        <div class="flex items-center justify-end gap-1">
                            <button type="button" onclick="window.toggleActivoCupon(${c.id}, ${parseInt(c.activo) === 1 ? 0 : 1})" class="p-1 rounded text-slate-400 hover:text-slate-700 transition-colors cursor-pointer" title="${parseInt(c.activo) === 1 ? 'Pausar' : 'Activar'}">
                                <span class="material-symbols-outlined text-[17px]">${parseInt(c.activo) === 1 ? 'pause_circle' : 'play_circle'}</span>
                            </button>
                            <button type="button" onclick="window.abrirModalEliminarCupon(${c.id}, '${c.codigo}')" class="p-1 rounded text-slate-400 hover:text-red-600 transition-colors cursor-pointer" title="Eliminar cupón">
                                <span class="material-symbols-outlined text-[17px]">delete</span>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        });

        html += `
                    </tbody>
                </table>
            </div>
        `;

        container.innerHTML = html;
    })
    .catch(err => {
        clearTimeout(timeoutId);
        container.innerHTML = `
            <div class="p-6 text-center text-slate-400 text-xs">
                <span class="material-symbols-outlined text-3xl mb-1 text-slate-300 block">confirmation_number</span>
                Aún no tienes cupones creados. Haz clic en "Crear Cupón" para comenzar.
            </div>
        `;
    });
};

window.cargarServiciosParaCupones = function(callback) {
    if (window._cuponesServiciosCache) {
        if (callback) callback(window._cuponesServiciosCache);
        return;
    }
    fetch('backend/gestionar_servicios.php')
    .then(r => r.json())
    .then(data => {
        window._cuponesServiciosCache = Array.isArray(data) ? data : (data.servicios || []);
        if (callback) callback(window._cuponesServiciosCache);
    })
    .catch(() => {
        if (callback) callback([]);
    });
};

window.cargarProfesionalesParaCupones = function(callback) {
    if (window._cuponesProfesionalesCache) {
        if (callback) callback(window._cuponesProfesionalesCache);
        return;
    }
    fetch('backend/gestionar_profesionales.php')
    .then(r => r.json())
    .then(data => {
        const profs = Array.isArray(data) ? data : (data.profesionales || []);
        window._cuponesProfesionalesCache = profs;
        if (callback) callback(profs);
    })
    .catch(() => {
        if (callback) callback([]);
    });
};

window.abrirModalCrearCupon = function() {
    const modal = document.getElementById('modalCrearCupon');
    if (!modal) return;
    const errDiv = document.getElementById('nuevoCuponErrorMsg');
    if (errDiv) errDiv.classList.add('hidden');
    
    // Set default expiration date to 30 days ahead
    const d = new Date();
    d.setDate(d.getDate() + 30);
    const expInput = document.getElementById('nuevoCuponFechaExp');
    if (expInput) expInput.value = d.toISOString().split('T')[0];

    window.generarCodigoAleatorioCupon();

    // Poblar selectores de profesional y servicio
    const profSelect = document.getElementById('nuevoCuponProfesional');
    const svcSelect = document.getElementById('nuevoCuponServicio');
    const profNote = document.getElementById('nuevoCuponProfNote');

    if (window.isProfessionalUser) {
        if (profSelect) {
            profSelect.classList.add('hidden');
        }
        if (profNote) {
            profNote.classList.remove('hidden');
            profNote.textContent = 'Este cupón se creará exclusivamente para tus turnos personales.';
        }

        // Cargar solo los servicios de este profesional
        window.cargarServiciosParaCupones(services => {
            if (!svcSelect) return;
            svcSelect.innerHTML = '<option value="">Todos mis servicios</option>';
            const myName = (window.currentUserName || '').toLowerCase().trim();
            const myServices = services.filter(s => {
                if (!s.profesional) return true;
                const p = s.profesional.toLowerCase().trim();
                return !myName || p === myName || p.includes(myName);
            });
            myServices.forEach(s => {
                const opt = document.createElement('option');
                opt.value = s.id;
                opt.textContent = `${s.nombre} ($${s.precio || 0})`;
                svcSelect.appendChild(opt);
            });
        });
    } else {
        if (profSelect) {
            profSelect.classList.remove('hidden');
            profSelect.innerHTML = '<option value="">Todos los profesionales (Negocio completo)</option>';
        }
        if (profNote) profNote.classList.add('hidden');

        window.cargarProfesionalesParaCupones(profs => {
            if (profSelect) {
                profs.forEach(p => {
                    const opt = document.createElement('option');
                    opt.value = p.nombre;
                    opt.textContent = p.nombre;
                    profSelect.appendChild(opt);
                });
            }
        });

        window.cargarServiciosParaCupones(services => {
            if (!svcSelect) return;
            svcSelect.innerHTML = '<option value="">Todos los servicios</option>';
            services.forEach(s => {
                const opt = document.createElement('option');
                opt.value = s.id;
                const profLabel = s.profesional ? ` [${s.profesional}]` : '';
                opt.textContent = `${s.nombre}${profLabel} ($${s.precio || 0})`;
                svcSelect.appendChild(opt);
            });
        });
    }

    modal.classList.remove('hidden');
    if (typeof window.setModalScrollLock === 'function') window.setModalScrollLock(true);
};

window.cerrarModalCrearCupon = function() {
    const modal = document.getElementById('modalCrearCupon');
    if (modal) modal.classList.add('hidden');
    if (typeof window.setModalScrollLock === 'function') window.setModalScrollLock(false);
};

window.generarCodigoAleatorioCupon = function() {
    const input = document.getElementById('nuevoCuponCodigo');
    if (!input) return;
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = 'PROMO';
    for (let i = 0; i < 4; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    input.value = code;
};

window.guardarNuevoCupon = function(e) {
    e.preventDefault();
    const btn = document.getElementById('btnGuardarCupon');
    const errDiv = document.getElementById('nuevoCuponErrorMsg');
    if (errDiv) errDiv.classList.add('hidden');

    const nombre = document.getElementById('nuevoCuponNombre').value.trim();
    const codigo = document.getElementById('nuevoCuponCodigo').value.trim().toUpperCase();
    const pct = parseInt(document.getElementById('nuevoCuponPct').value) || 10;
    const fechaExp = document.getElementById('nuevoCuponFechaExp').value;
    const usosRaw = document.getElementById('nuevoCuponUsos').value.trim();
    const usos = usosRaw === '' ? 0 : Math.max(1, parseInt(usosRaw) || 0);
    const esAcumulable = document.getElementById('nuevoCuponAcumulable')?.checked ? 1 : 0;

    const profSelect = document.getElementById('nuevoCuponProfesional');
    const svcSelect = document.getElementById('nuevoCuponServicio');
    const profAsignado = (profSelect && !profSelect.classList.contains('hidden')) ? profSelect.value : null;
    const svcId = (svcSelect && svcSelect.value) ? parseInt(svcSelect.value) : null;

    if (!codigo) {
        if (errDiv) { errDiv.textContent = 'Ingresa un código para el cupón.'; errDiv.classList.remove('hidden'); }
        return;
    }

    if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }

    fetch('backend/cupones_negocio.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            action: 'crear',
            nombre: nombre,
            codigo: codigo,
            porcentaje_descuento: pct,
            fecha_expiracion: fechaExp,
            usos_maximos: usos,
            es_acumulable: esAcumulable,
            profesional_asignado: profAsignado,
            id_servicio: svcId
        })
    })
    .then(res => res.json())
    .then(data => {
        if (data.success) {
            if (typeof showToast === 'function') showToast('Cupón creado exitosamente.', 'success');
            window.cerrarModalCrearCupon();
            window.cargarCuponesNegocio();
        } else {
            if (errDiv) { errDiv.textContent = data.error || 'No se pudo crear el cupón.'; errDiv.classList.remove('hidden'); }
        }
    })
    .catch(() => {
        if (errDiv) { errDiv.textContent = 'Error de conexión.'; errDiv.classList.remove('hidden'); }
    })
    .finally(() => {
        if (btn) { btn.disabled = false; btn.innerHTML = '<span class="material-symbols-outlined text-[16px]">check</span> Guardar Cupón'; }
    });
};

window.toggleActivoCupon = function(id, nuevoEstado) {
    fetch('backend/cupones_negocio.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle_activo', id: id, activo: nuevoEstado })
    })
    .then(res => res.json())
    .then(data => {
        if (data.success) {
            window.cargarCuponesNegocio();
        } else {
            if (typeof showToast === 'function') showToast(data.error || 'Error al cambiar estado.', 'error');
        }
    });
};

window._cuponIdAEliminar = null;
window.abrirModalEliminarCupon = function(id, codigo) {
    window._cuponIdAEliminar = id;
    const modal = document.getElementById('modalConfirmEliminarCupon');
    const txt = document.getElementById('txtConfirmEliminarCupon');
    if (txt) txt.textContent = `¿Seguro que deseas eliminar el cupón "${codigo}"? Ya no podrá ser canjeado por clientes.`;
    if (modal) modal.classList.remove('hidden');

    const btnConfirm = document.getElementById('btnConfirmarBorradoCupon');
    if (btnConfirm) {
        btnConfirm.onclick = () => {
            fetch('backend/cupones_negocio.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'eliminar', id: window._cuponIdAEliminar })
            })
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    if (typeof showToast === 'function') showToast('Cupón eliminado con éxito.', 'success');
                    window.cerrarModalEliminarCupon();
                    window.cargarCuponesNegocio();
                } else {
                    if (typeof showToast === 'function') showToast(data.error || 'Error al eliminar.', 'error');
                }
            });
        };
    }
};

window.cerrarModalEliminarCupon = function() {
    window._cuponIdAEliminar = null;
    const modal = document.getElementById('modalConfirmEliminarCupon');
    if (modal) modal.classList.add('hidden');
};

document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        if (typeof window.cargarCuponesNegocio === 'function') {
            window.cargarCuponesNegocio();
        }
    }, 600);
});