let allClientes = [];
let allServicios = [];
let filtroActual = 'todos';
let isPremiumAccount = true;
let isProfUsuario = false;
let profNombreUsuario = '';
let currentPlanName = 'Simple';
let negocioRutaUnica = '';
let negocioNombreUnico = '';
let alumnosAsociadosTotal = 0;
let alumnosLimiteContratado = 100;

document.addEventListener('DOMContentLoaded', () => {
    cargarClientes();
    setInterval(() => { if (!document.hidden) cargarClientes(); }, 30000);
});

function cargarClientes() {
    fetch('backend/gestionar_clientes.php')
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                allClientes = data.data || [];
                allServicios = data.servicios || [];
                isPremiumAccount = data.is_premium !== undefined ? data.is_premium : true;
                isProfUsuario = !!data.is_prof;
                profNombreUsuario = data.prof_name || '';
                currentPlanName = data.plan || 'Simple';
                negocioRutaUnica = data.negocio_ruta || '';
                negocioNombreUnico = data.negocio_nombre || '';
                alumnosAsociadosTotal = (data.alumnos_asociados !== undefined) ? parseInt(data.alumnos_asociados, 10) : allClientes.length;
                alumnosLimiteContratado = (data.alumnos_limite !== undefined && parseInt(data.alumnos_limite, 10) > 0) ? parseInt(data.alumnos_limite, 10) : 100;
                
                // Actualizar inmediatamente la insignia de clases de la semana al entrar al módulo
                if (data.clases_semana_count !== undefined) {
                    const badgeTab = document.getElementById('badgeSemanaInscriptosCount');
                    if (badgeTab) {
                        badgeTab.textContent = data.clases_semana_count;
                        badgeTab.classList.remove('hidden');
                    }
                }

                poblarServiciosDropdowns();
                actualizarEnlaceUnicoView();
                verificarRestriccionPremium();
                actualizarMetricas();
                renderTablaAlumnos();
            } else {
                const errReason = data.error || 'No se pudieron cargar los datos de alumnos';
                console.error('⚠️ [Error de Carga - Clientes/Alumnos] No se pudo volver a cargar la información. Motivo:', errReason);
                if (errReason.toLowerCase().includes('inicia sesión') || errReason.toLowerCase().includes('autorizado') || errReason.toLowerCase().includes('sesión expirada')) {
                    window.location.href = 'login.html';
                } else if (errReason.toLowerCase().includes('permisos')) {
                    sessionStorage.setItem('agendatina_perm_notice', errReason);
                    window.location.href = 'dashboard.html';
                } else if (typeof showToast === 'function') {
                    showToast(errReason, 'error');
                }
            }
        })
        .catch(err => console.error('⚠️ [Error de Carga - Clientes/Alumnos] Desconexión de red o fallo al volver a cargar información:', err));
}

function verificarRestriccionPremium() {
    let banner = document.getElementById('bannerPremiumLock');
    if (!isPremiumAccount) {
        if (!banner) {
            banner = document.createElement('div');
            banner.id = 'bannerPremiumLock';
            banner.className = 'mb-8 bg-gradient-to-r from-amber-500/10 via-orange-500/10 to-red-500/10 border-2 border-orange-400/60 rounded-3xl p-6 md:p-8 flex flex-col md:flex-row items-center justify-between gap-6 shadow-sm';
            banner.innerHTML = `
                <div class="flex items-center gap-5 text-left">
                    <div class="w-16 h-16 rounded-2xl bg-orange-500 text-white flex items-center justify-center font-bold shrink-0 shadow-lg shadow-orange-500/30">
                        <span class="material-symbols-outlined text-3xl">lock</span>
                    </div>
                    <div>
                        <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-100 border border-orange-200 text-orange-800 text-[11px] font-black uppercase tracking-wider mb-2">
                            <span>🔒 Módulo Exclusivo Plan Premium</span>
                        </div>
                        <h3 class="text-xl md:text-2xl font-extrabold text-slate-900">La gestión de alumnos y cupos requiere Plan Premium</h3>
                        <p class="text-xs md:text-sm text-slate-600 mt-1 max-w-xl">Tu cuenta posee actualmente el <strong>Plan ${currentPlanName}</strong>. Para registrar alumnos, administrar créditos, controlar vencimientos de pases y habilitar el Portal de Alumnos, actualiza tu suscripción.</p>
                    </div>
                </div>
                <a href="perfil.html" class="bg-gradient-to-r from-orange-600 to-amber-500 hover:from-orange-700 hover:to-amber-600 text-white font-extrabold px-6 py-3.5 rounded-2xl shadow-lg shadow-orange-500/25 hover:scale-[1.02] active:scale-95 transition-all text-xs md:text-sm flex items-center gap-2 shrink-0">
                    <span class="material-symbols-outlined text-[20px]">workspace_premium</span> Mejorar a Plan Premium
                </a>
            `;
            const mainContainer = document.querySelector('main');
            if (mainContainer) mainContainer.insertBefore(banner, mainContainer.firstElementChild);
        }
    } else if (banner) {
        banner.remove();
    }
}

function showPremiumModalNotice() {
    if (typeof showConfirm === 'function') {
        showConfirm({
            title: '🔒 Función Exclusiva Plan Premium',
            message: `El registro y administración de alumnos y créditos de clases está disponible exclusivamente para cuentas con <strong>Plan Premium</strong>.<br><br>¿Deseas conocer los detalles del Plan Premium e impulsar tu negocio?`,
            confirmText: 'Ver Plan Premium',
            confirmColor: 'orange',
            onConfirm: () => { window.location.href = 'perfil.html'; }
        });
    } else {
        alert('Esta función es exclusiva del Plan Premium. Actualiza tu plan en la sección Perfil.');
        window.location.href = 'perfil.html';
    }
}

function actualizarMetricas() {
    const total = Number.isFinite(alumnosAsociadosTotal) ? alumnosAsociadosTotal : allClientes.length;
    const limite = Math.max(1, parseInt(alumnosLimiteContratado, 10) || 100);
    const pct = Math.min(100, Math.round((total / limite) * 100));
    const activos = allClientes.filter(c => c.estado_calculado === 'activo').length;
    const sinPases = allClientes.filter(c => c.estado_calculado === 'sin_pases').length;
    const vencidos = allClientes.filter(c => c.estado_calculado === 'vencido').length;

    if (document.getElementById('statTotalAlumnos')) document.getElementById('statTotalAlumnos').textContent = total;
    if (document.getElementById('statLimiteAlumnos')) document.getElementById('statLimiteAlumnos').textContent = limite;
    const barEl = document.getElementById('barCapacidadAlumnos');
    if (barEl) {
        barEl.style.width = `${pct}%`;
        barEl.className = `h-full rounded-full transition-all duration-500 ${pct >= 100 ? 'bg-rose-500' : (pct >= 80 ? 'bg-amber-500' : 'bg-orange-500')}`;
    }
    const hintEl = document.getElementById('statCapacidadAlumnosHint');
    if (hintEl) {
        const disponibles = Math.max(0, limite - total);
        hintEl.textContent = pct >= 100
            ? `Límite alcanzado (${total} de ${limite} asociados)`
            : `${pct}% usado · ${disponibles} lugares disponibles`;
    }
    if (document.getElementById('statAlumnosActivos')) document.getElementById('statAlumnosActivos').textContent = activos;
    if (document.getElementById('statAlumnosSinPases')) document.getElementById('statAlumnosSinPases').textContent = sinPases;
    if (document.getElementById('statAlumnosVencidos')) document.getElementById('statAlumnosVencidos').textContent = vencidos;
}

let serviciosAlumnoEnEdicion = [];

function renderTablaAlumnos() {
    const tbody = document.getElementById('tablaAlumnosBody');
    if (!tbody) return;

    const query = (document.getElementById('inputBuscarAlumno')?.value || '').toLowerCase().trim();

    let filtrados = allClientes.filter(c => {
        // Filtro por búsqueda
        const matchQuery = !query || 
            c.nombre_completo.toLowerCase().includes(query) || 
            c.email.toLowerCase().includes(query) || 
            (c.telefono && c.telefono.toLowerCase().includes(query));

        // Filtro por estado tab
        const matchEstado = filtroActual === 'todos' || c.estado_calculado === filtroActual;

        return matchQuery && matchEstado;
    });

    if (filtrados.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="py-12 text-center text-slate-400">
                    <span class="material-symbols-outlined text-4xl mb-2 text-slate-300">person_off</span>
                    <p class="font-bold text-slate-600 text-sm">No se encontraron alumnos</p>
                    <p class="text-xs text-slate-400 mt-0.5">Probá cambiando la búsqueda o cargá un nuevo alumno.</p>
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = filtrados.map(c => {
        let badgeHtml = '';
        if (c.estado_calculado === 'vencido') {
            badgeHtml = `<span class="inline-flex items-center gap-1 bg-rose-100 text-rose-800 px-2.5 py-1 rounded-full text-[10px] font-extrabold"><span class="w-1.5 h-1.5 rounded-full bg-rose-500"></span> Vencido</span>`;
        } else if (c.estado_calculado === 'sin_pases') {
            badgeHtml = `<span class="inline-flex items-center gap-1 bg-amber-100 text-amber-800 px-2.5 py-1 rounded-full text-[10px] font-extrabold"><span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span> Sin Pases</span>`;
        } else {
            badgeHtml = `<span class="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 px-2.5 py-1 rounded-full text-[10px] font-extrabold"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Activo</span>`;
        }

        // Obtener lista de servicios asignados (soporte para múltiples servicios o legado)
        let sList = [];
        try {
            if (typeof c.servicios_pases_json === 'string' && c.servicios_pases_json.trim()) {
                sList = JSON.parse(c.servicios_pases_json || '[]');
            } else if (Array.isArray(c.servicios_pases_json)) {
                sList = c.servicios_pases_json;
            }
        } catch(e) { sList = []; }

        if (!Array.isArray(sList) || sList.length === 0) {
            const legNombre = c.servicio || (c.id_servicio ? (allServicios.find(s => s.id == c.id_servicio)?.nombre || '') : '');
            if (legNombre || c.id_servicio) {
                sList = [{
                    id_servicio: c.id_servicio,
                    servicio: legNombre,
                    etiqueta_pase: '',
                    pases_disponibles: c.pases_disponibles,
                    pases_totales: c.pases_totales || c.pases_disponibles,
                    fecha_vencimiento: c.fecha_vencimiento
                }];
            }
        }

        let serviciosBadgesHtml = '';
        if (sList.length > 0) {
            serviciosBadgesHtml = sList.map(s => {
                const gNom = (s.grupo_pase || '').trim();
                const sNom = gNom ? `Grupo ${gNom}` : (s.servicio || (allServicios.find(x => x.id == s.id_servicio)?.nombre || 'Servicio'));
                const tag = s.etiqueta_pase ? `<span class="${gNom ? 'text-fuchsia-700' : 'text-orange-600'} font-bold ml-1">🏷️ ${escapeHtml(s.etiqueta_pase)}</span>` : '';
                const pDisp = s.pases_disponibles ?? 0;
                const pTot = s.pases_totales ?? pDisp;
                const pillCls = gNom
                    ? 'bg-fuchsia-50/90 text-fuchsia-950 border-fuchsia-200/80'
                    : 'bg-orange-50/90 text-orange-950 border-orange-200/80';
                const iconName = gNom ? 'workspaces' : 'fitness_center';
                const iconCls = gNom ? 'text-fuchsia-600' : 'text-orange-600';
                return `
                    <div class="inline-flex items-center gap-1.5 ${pillCls} border px-2.5 py-1 rounded-lg text-[10px] font-extrabold mr-1.5 mb-1 shadow-2xs">
                        <span class="material-symbols-outlined text-[13px] ${iconCls} shrink-0">${iconName}</span>
                        <span>${escapeHtml(sNom)}</span>
                        ${tag}
                        <span class="bg-white/80 border ${gNom ? 'border-fuchsia-200 text-fuchsia-800' : 'border-orange-200 text-orange-800'} px-1.5 py-0.2 rounded-md font-black">${pDisp}/${pTot}</span>
                    </div>
                `;
            }).join('');
        } else {
            serviciosBadgesHtml = `<button type="button" onclick="editarCliente(${c.id})" class="inline-flex items-center gap-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300/80 px-2 py-0.5 rounded-md text-[10px] font-extrabold mt-0.5 transition-colors" title="Haz click para asignarle un servicio"><span class="material-symbols-outlined text-[12px]">add_link</span> Sin servicio (Asignar)</button>`;
        }

        const vencText = c.fecha_vencimiento ? formatearFecha(c.fecha_vencimiento) : 'Sin Vencimiento';

        return `
            <tr class="hover:bg-slate-50/80 transition-colors">
                <td class="py-4 px-6">
                    <div class="flex items-start gap-3">
                        <div class="w-9 h-9 rounded-xl bg-orange-100 text-orange-700 font-extrabold flex items-center justify-center text-sm shrink-0 mt-0.5">
                            ${c.nombre_completo.charAt(0).toUpperCase()}
                        </div>
                        <div>
                            <strong class="text-slate-900 font-bold block text-xs sm:text-sm mb-1">${c.nombre_completo}</strong>
                            <div class="flex flex-wrap items-center">
                                ${serviciosBadgesHtml}
                            </div>
                            ${c.notas ? `<span class="text-[11px] text-slate-400 block line-clamp-1 mt-0.5">${escapeHtml(c.notas)}</span>` : ''}
                        </div>
                    </div>
                </td>
                <td class="py-4 px-6">
                    <div class="text-slate-700 font-medium">${c.email}</div>
                    ${c.telefono ? `<div class="text-slate-400 text-[11px]">${c.telefono}</div>` : ''}
                </td>
                <td class="py-4 px-6">
                    <div class="flex items-center gap-2">
                        <span class="text-sm font-extrabold text-slate-900">${c.pases_disponibles}</span>
                        <span class="text-[11px] text-slate-400 font-semibold">de ${c.pases_totales || c.pases_disponibles} clases</span>
                        <button onclick="openModalAddPases(${c.id})" class="ml-1 text-emerald-600 hover:text-emerald-700 bg-emerald-50 hover:bg-emerald-100 p-1 rounded-lg transition-colors cursor-pointer" title="Añadir clases o renovar pases">
                            <span class="material-symbols-outlined text-[16px]">add_circle</span>
                        </button>
                    </div>
                    ${sList.length > 1 ? `<span class="text-[10px] text-slate-400 font-bold block mt-0.5">${sList.length} servicios asignados</span>` : ''}
                </td>
                <td class="py-4 px-6 font-medium text-slate-600">
                    ${vencText}
                </td>
                <td class="py-4 px-6 text-center">
                    ${badgeHtml}
                </td>
                <td class="py-4 px-6 text-right">
                    <div class="flex items-center justify-end gap-1.5">
                        <button onclick="openModalRegistrarLlegada(${c.id})" class="p-2 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-xl transition-colors cursor-pointer" title="Registrar llegada presencial (-1 clase)">
                            <span class="material-symbols-outlined text-[18px]">how_to_reg</span>
                        </button>
                        <button onclick="editarCliente(${c.id})" class="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer" title="Editar Alumno">
                            <span class="material-symbols-outlined text-[18px]">edit</span>
                        </button>
                        <button onclick="eliminarCliente(${c.id}, '${escapeHtml(c.nombre_completo)}')" class="p-2 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer" title="Eliminar Alumno">
                            <span class="material-symbols-outlined text-[18px]">delete</span>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

function obtenerGruposDePases() {
    const map = new Map();
    if (!Array.isArray(allServicios)) return [];
    allServicios.forEach(s => {
        const g = (s.grupo_pase || '').trim();
        if (!g) return;
        const key = g.toLowerCase();
        if (!map.has(key)) {
            map.set(key, { nombre: g, servicios: [], paquetes: [] });
        }
        const entry = map.get(key);
        entry.servicios.push(s);
        obtenerPaquetesDeServicio(s.id).forEach(p => {
            const cupos = parseInt(p.cupos, 10) || 1;
            const precio = parseFloat(p.precio || 0);
            const etq = (p.etiqueta || `${g} ${cupos} Clases`).trim();
            if (!entry.paquetes.some(ep => ep.cupos === cupos && ep.precio === precio && ep.etiqueta.toLowerCase() === etq.toLowerCase())) {
                entry.paquetes.push({ ...p, cupos, precio, etiqueta: etq });
            }
        });
    });
    return Array.from(map.values());
}

function poblarServiciosDropdowns() {
    const selInvite = document.getElementById('inviteModalServicio');
    if (selInvite) {
        const currentVal = selInvite.value;
        const grupos = obtenerGruposDePases();
        let html = '<option value="">-- Seleccionar Grupo o Servicio --</option>';
        if (grupos.length > 0) {
            html += '<optgroup label="Grupos de Pases Compartidos">';
            grupos.forEach(g => {
                html += `<option value="grupo:${escapeHtml(g.nombre)}">🏷️ Grupo ${escapeHtml(g.nombre)} (${g.servicios.length} ${g.servicios.length === 1 ? 'servicio' : 'servicios'})</option>`;
            });
            html += '</optgroup>';
        }
        html += '<optgroup label="Pase Libre y Servicios Individuales">';
        html += '<option value="0">🎟️ Pase Libre (Todas las Clases)</option>';
        allServicios.forEach(s => {
            const gBadge = (s.grupo_pase || '').trim() ? ` · Grupo ${s.grupo_pase.trim()}` : '';
            html += `<option value="${s.id}">${escapeHtml(s.nombre)}${escapeHtml(gBadge)}</option>`;
        });
        html += '</optgroup>';
        selInvite.innerHTML = html;
        if (currentVal) {
            selInvite.value = currentVal;
        } else if (grupos.length === 1 && allServicios.length === 0) {
            selInvite.value = `grupo:${grupos[0].nombre}`;
        } else if (allServicios.length === 1 && grupos.length === 0) {
            selInvite.value = allServicios[0].id;
        }
    }
}

function obtenerPaquetesDeServicio(servId) {
    if (!servId) return [];
    const serv = allServicios.find(s => s.id == servId);
    if (!serv) return [];

    let pkgs = [];
    try {
        if (typeof serv.precios_paquetes_json === 'string') {
            pkgs = JSON.parse(serv.precios_paquetes_json || '[]');
        } else if (Array.isArray(serv.precios_paquetes_json)) {
            pkgs = serv.precios_paquetes_json;
        }
    } catch(e) { pkgs = []; }

    return Array.isArray(pkgs)
        ? pkgs
            .map(p => ({
                ...p,
                cupos: parseInt(p.cupos ?? p.pases ?? p.clases ?? 0, 10),
                etiqueta: (p.etiqueta || p.nombre || '').trim()
            }))
            .filter(p => p.cupos > 0)
        : [];
}

// -------------------------------------------------------------
// MANEJO DE FILAS DINÁMICAS DE SERVICIOS Y PASES EN EL MODAL
// -------------------------------------------------------------
function obtenerServiciosPaseLibre() {
    if (!Array.isArray(allServicios)) return [];
    return allServicios.filter(s => {
        const pkgs = obtenerPaquetesDeServicio(s.id);
        return pkgs.some(p => Boolean(p.es_pase_libre));
    });
}

function obtenerServiciosExclusivos() {
    if (!Array.isArray(allServicios)) return [];
    const excl = allServicios.filter(s => {
        const pkgs = obtenerPaquetesDeServicio(s.id);
        return pkgs.length === 0 || pkgs.some(p => !p.es_pase_libre);
    });
    return excl.length > 0 ? excl : allServicios;
}

function obtenerPaquetesPaseLibreCompartidos() {
    const seen = new Set();
    const res = [];
    if (!Array.isArray(allServicios)) return res;
    allServicios.forEach(s => {
        obtenerPaquetesDeServicio(s.id).forEach(p => {
            if (p.es_pase_libre) {
                const cupos = parseInt(p.cupos, 10) || 1;
                const precio = parseFloat(p.precio || 0);
                const etq = (p.etiqueta || `Pase Libre ${cupos} Clases`).trim();
                const key = `${cupos}|${precio}|${etq.toLowerCase()}`;
                if (!seen.has(key)) {
                    seen.add(key);
                    res.push({ ...p, cupos, precio, etiqueta: etq, es_pase_libre: true });
                }
            }
        });
    });
    return res;
}

function onTipoPaseRowChange(idx, tipo) {
    if (!serviciosAlumnoEnEdicion[idx]) return;
    if (tipo === 'grupo') {
        const grupos = obtenerGruposDePases();
        const g0 = grupos[0] || null;
        const gName = g0 ? g0.nombre : '';
        const p0 = (g0 && g0.paquetes.length > 0) ? g0.paquetes[0] : null;
        const c = p0 ? parseInt(p0.cupos, 10) : (parseInt(serviciosAlumnoEnEdicion[idx].pases_disponibles, 10) || 8);
        serviciosAlumnoEnEdicion[idx].id_servicio = 0;
        serviciosAlumnoEnEdicion[idx].grupo_pase = gName;
        serviciosAlumnoEnEdicion[idx].servicio = gName ? `Grupo: ${gName}` : 'Grupo Compartido';
        serviciosAlumnoEnEdicion[idx].es_pase_libre = false;
        serviciosAlumnoEnEdicion[idx].pases_disponibles = c;
        serviciosAlumnoEnEdicion[idx].pases_totales = c;
        serviciosAlumnoEnEdicion[idx].etiqueta_pase = p0 ? (p0.etiqueta || `${gName} ${c} Clases`) : (gName ? `${gName} ${c} Clases` : `Pase ${c} Clases`);
        serviciosAlumnoEnEdicion[idx].es_manual = !p0;
        renderServiciosAlumnoRows();
    } else if (tipo === 'libre') {
        const librePkgs = obtenerPaquetesPaseLibreCompartidos();
        const p0 = librePkgs[0] || null;
        const c = p0 ? parseInt(p0.cupos, 10) : (parseInt(serviciosAlumnoEnEdicion[idx].pases_disponibles, 10) || 8);
        serviciosAlumnoEnEdicion[idx].id_servicio = 0;
        serviciosAlumnoEnEdicion[idx].grupo_pase = '';
        serviciosAlumnoEnEdicion[idx].servicio = 'Pase Libre (Todas las Clases)';
        serviciosAlumnoEnEdicion[idx].es_pase_libre = true;
        serviciosAlumnoEnEdicion[idx].pases_disponibles = c;
        serviciosAlumnoEnEdicion[idx].pases_totales = c;
        serviciosAlumnoEnEdicion[idx].etiqueta_pase = p0 ? (p0.etiqueta || `Pase Libre ${c} Clases`) : `Pase Libre ${c} Clases`;
        serviciosAlumnoEnEdicion[idx].es_manual = !p0;
        renderServiciosAlumnoRows();
    } else {
        serviciosAlumnoEnEdicion[idx].grupo_pase = '';
        const exclServs = obtenerServiciosExclusivos();
        const firstExcl = exclServs[0] || allServicios[0] || null;
        if (firstExcl) {
            onServicioRowChange(idx, firstExcl.id);
        } else {
            serviciosAlumnoEnEdicion[idx].id_servicio = null;
            serviciosAlumnoEnEdicion[idx].servicio = '';
            serviciosAlumnoEnEdicion[idx].es_pase_libre = false;
            renderServiciosAlumnoRows();
        }
    }
}

function onGrupoPaseRowChange(idx, grupoNombre) {
    if (!serviciosAlumnoEnEdicion[idx]) return;
    const gTrim = (grupoNombre || '').trim();
    const grupos = obtenerGruposDePases();
    const gObj = grupos.find(g => g.nombre.toLowerCase() === gTrim.toLowerCase());
    const p0 = (gObj && gObj.paquetes.length > 0) ? gObj.paquetes[0] : null;
    const c = p0 ? parseInt(p0.cupos, 10) : (parseInt(serviciosAlumnoEnEdicion[idx].pases_disponibles, 10) || 8);
    serviciosAlumnoEnEdicion[idx].id_servicio = 0;
    serviciosAlumnoEnEdicion[idx].grupo_pase = gTrim;
    serviciosAlumnoEnEdicion[idx].servicio = gTrim ? `Grupo: ${gTrim}` : 'Grupo Compartido';
    serviciosAlumnoEnEdicion[idx].es_pase_libre = false;
    serviciosAlumnoEnEdicion[idx].pases_disponibles = c;
    serviciosAlumnoEnEdicion[idx].pases_totales = c;
    serviciosAlumnoEnEdicion[idx].etiqueta_pase = p0 ? (p0.etiqueta || `${gTrim} ${c} Clases`) : (gTrim ? `${gTrim} ${c} Clases` : `Pase ${c} Clases`);
    serviciosAlumnoEnEdicion[idx].es_manual = !p0;
    renderServiciosAlumnoRows();
}

function setGrupoPasePreset(idx, qty) {
    if (!serviciosAlumnoEnEdicion[idx]) return;
    const gNom = (serviciosAlumnoEnEdicion[idx].grupo_pase || 'Grupo').trim();
    serviciosAlumnoEnEdicion[idx].pases_disponibles = qty;
    serviciosAlumnoEnEdicion[idx].pases_totales = qty;
    serviciosAlumnoEnEdicion[idx].etiqueta_pase = `${gNom} ${qty} Clases`;
    serviciosAlumnoEnEdicion[idx].es_manual = true;
    renderServiciosAlumnoRows();
}

function renderServiciosAlumnoRows() {
    const canAddMore = Array.isArray(allServicios) && (serviciosAlumnoEnEdicion.length === 0 ? allServicios.length > 0 : serviciosAlumnoEnEdicion.length < (allServicios.length + 1));
    const btnTop = document.getElementById('btnAsignarOtroServTop');
    const btnBot = document.getElementById('btnAsignarOtroServBottom');
    if (btnTop) btnTop.classList.toggle('hidden', !canAddMore);
    if (btnBot) btnBot.classList.toggle('hidden', !canAddMore);
    const container = document.getElementById('serviciosAlumnoLista');
    if (!container) return;

    if (serviciosAlumnoEnEdicion.length === 0) {
        container.innerHTML = `
            <div class="p-4 bg-amber-50/70 border border-amber-200 rounded-2xl text-center">
                <span class="material-symbols-outlined text-amber-600 text-2xl mb-1">warning</span>
                <p class="text-xs font-bold text-amber-900">No se ha asignado ningún servicio al alumno.</p>
                <p class="text-[11px] text-amber-700 mt-0.5">Haz click en "+ Asignar Servicio" para configurar sus clases.</p>
            </div>
        `;
        return;
    }

    const defaultVencDate = new Date();
    defaultVencDate.setDate(defaultVencDate.getDate() + 30);
    const defaultVencIso = defaultVencDate.toISOString().split('T')[0];

    const serviciosConPaseLibre = obtenerServiciosPaseLibre();
    const serviciosExclusivos = obtenerServiciosExclusivos();
    const paquetesLibreCompartidos = obtenerPaquetesPaseLibreCompartidos();
    const gruposDePases = obtenerGruposDePases();

    container.innerHTML = serviciosAlumnoEnEdicion.map((item, idx) => {
        const totalRows = serviciosAlumnoEnEdicion.length;
        const itemGrupo = (item.grupo_pase || '').trim();
        const isGrupo = itemGrupo !== '';
        const isPaseLibre = !isGrupo && (item.id_servicio === 0 || item.id_servicio === '0' || Boolean(item.es_pase_libre));
        const grupoObj = isGrupo ? gruposDePases.find(g => g.nombre.toLowerCase() === itemGrupo.toLowerCase()) : null;

        // Paquetes aplicables según tipo de pase
        const pkgs = isGrupo
            ? (grupoObj ? grupoObj.paquetes : [])
            : (isPaseLibre ? paquetesLibreCompartidos : obtenerPaquetesDeServicio(item.id_servicio).filter(p => !p.es_pase_libre));

        // Opciones de servicios exclusivos (solo se muestra cuando elige Pase Exclusivo)
        let servOptionsHtml = `<option value="">-- Seleccionar Servicio Exclusivo --</option>`;
        serviciosExclusivos.forEach(s => {
            const isSel = !isGrupo && !isPaseLibre && s.id == item.id_servicio ? 'selected' : '';
            const cupoText = s.cupo_maximo ? `${s.cupo_maximo} cupos` : '1 cupo';
            servOptionsHtml += `<option value="${s.id}" ${isSel}>${escapeHtml(s.nombre)} (${cupoText})</option>`;
        });

        let grupoOptionsHtml = `<option value="">-- Seleccionar Grupo --</option>`;
        gruposDePases.forEach(g => {
            const isSel = isGrupo && g.nombre.toLowerCase() === itemGrupo.toLowerCase() ? 'selected' : '';
            grupoOptionsHtml += `<option value="${escapeHtml(g.nombre)}" ${isSel}>🏷️ Grupo ${escapeHtml(g.nombre)} (${g.servicios.length} servicios)</option>`;
        });

        let paqOptionsHtml = `<option value="">-- Seleccionar Paquete / Pase --</option>`;
        let matchedPkg = false;

        if (pkgs.length > 0) {
            pkgs.forEach(p => {
                const cupos = parseInt(p.cupos, 10);
                const precio = parseFloat(p.precio || 0);
                const precioFmt = precio > 0 ? ` - $${precio.toLocaleString('es-AR')}` : '';
                const textoOpcion = (p.etiqueta && p.etiqueta.trim())
                    ? `🏷️ ${escapeHtml(p.etiqueta)} (${cupos} clases${precioFmt})`
                    : `📦 Paquete ${cupos} clases${precioFmt}`;

                const isSelected = (!item.es_manual && (
                    (item.etiqueta_pase && item.etiqueta_pase === p.etiqueta) ||
                    (!item.etiqueta_pase && parseInt(item.pases_disponibles, 10) === cupos)
                ));
                if (isSelected) matchedPkg = true;

                paqOptionsHtml += `<option value="${cupos}" data-etiqueta="${escapeHtml(p.etiqueta || '')}" data-precio="${precio}" data-pase-libre="${isPaseLibre ? '1' : '0'}" ${isSelected ? 'selected' : ''}>${textoOpcion}</option>`;
            });
        }

        const isManualSelected = item.es_manual || (!matchedPkg && item.pases_disponibles !== undefined && item.pases_disponibles !== null);
        paqOptionsHtml += `<option value="manual" ${isManualSelected ? 'selected' : ''}>✍️ Carga Manual / Personalizada</option>`;

        const pasesDisp = item.pases_disponibles !== undefined && item.pases_disponibles !== null ? item.pases_disponibles : 4;
        const vencVal = item.fecha_vencimiento || defaultVencIso;

        const clasesLibreChips = serviciosConPaseLibre.length > 0
            ? `<div class="flex flex-wrap items-center gap-1 mt-1.5">${serviciosConPaseLibre.map(s => `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-white text-purple-800 border border-purple-200">${escapeHtml(s.nombre)}</span>`).join('')}</div>`
            : `<p class="text-[10px] text-amber-800 font-bold mt-1">⚠️ Aún no marcaste ningún servicio con paquetes de Pase Libre en la sección Servicios.</p>`;

        const clasesGrupoChips = (grupoObj && grupoObj.servicios.length > 0)
            ? `<div class="flex flex-wrap items-center gap-1 mt-1.5">${grupoObj.servicios.map(s => `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-white text-fuchsia-800 border border-fuchsia-200">${escapeHtml(s.nombre)}</span>`).join('')}</div>`
            : `<p class="text-[10px] text-amber-800 font-bold mt-1">⚠️ Asigná el mismo nombre de grupo en la sección Servicios para agrupar clases.</p>`;

        const rowBorderCls = isGrupo ? 'border-fuchsia-200' : (isPaseLibre ? 'border-purple-200' : 'border-orange-200/90');
        const rowBadgeCls = isGrupo ? 'bg-fuchsia-100 text-fuchsia-700' : (isPaseLibre ? 'bg-purple-100 text-purple-700' : 'bg-orange-100 text-orange-700');
        const rowTitleTxt = isGrupo ? `Grupo Compartido (${escapeHtml(itemGrupo)})` : (isPaseLibre ? 'Pase Libre Compartido' : 'Pase Exclusivo');

        return `
            <div class="p-3.5 bg-white border ${rowBorderCls} rounded-2xl shadow-2xs space-y-3 relative group" id="filaServicioAlumno_${idx}">
                <!-- Encabezado de la Fila -->
                <div class="flex items-center justify-between pb-2 border-b border-slate-100">
                    <div class="flex items-center gap-2">
                        <span class="w-5 h-5 rounded-full ${rowBadgeCls} text-[11px] font-black flex items-center justify-center shrink-0">${idx + 1}</span>
                        <span class="text-xs font-extrabold text-slate-800">${rowTitleTxt}</span>
                        ${item.etiqueta_pase ? `<span class="bg-amber-100 text-amber-800 text-[10px] font-extrabold px-2 py-0.5 rounded-full truncate max-w-[170px]">🏷️ ${escapeHtml(item.etiqueta_pase)}</span>` : ''}
                    </div>

                    ${totalRows > 1 ? `
                        <button type="button" onclick="eliminarFilaServicioAlumno(${idx})" class="text-rose-500 hover:text-rose-700 hover:bg-rose-50 px-2 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer" title="Quitar este pase">
                            <span class="material-symbols-outlined text-[14px]">delete</span> Quitar
                        </button>
                    ` : ''}
                </div>

                <!-- Paso 1: Tipo de Pase (Grupo Compartido vs Pase Libre vs Exclusivo) -->
                <div>
                    <label class="block text-[11px] font-bold text-slate-700 mb-1">Tipo de Pase *</label>
                    <select onchange="onTipoPaseRowChange(${idx}, this.value)" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-extrabold text-slate-900 focus:ring-2 focus:ring-orange-500 outline-none">
                        ${gruposDePases.length > 0 || isGrupo ? `<option value="grupo" ${isGrupo ? 'selected' : ''}>🏷️ Grupo de Pases Compartidos (Ej: Grupo ROSA)</option>` : ''}
                        <option value="libre" ${isPaseLibre ? 'selected' : ''}>🎟️ Pase Libre (Todas las clases con Pase Libre)</option>
                        <option value="exclusivo" ${!isGrupo && !isPaseLibre ? 'selected' : ''}>🔒 Pase Exclusivo (Elegir un servicio puntual)</option>
                    </select>
                </div>

                ${isGrupo ? `
                    <div class="p-2.5 bg-fuchsia-50/80 border border-fuchsia-200 rounded-xl space-y-2">
                        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <span class="text-[11px] font-bold text-fuchsia-950">🏷️ El alumno podrá usar sus clases en todos los servicios del grupo:</span>
                            <div class="flex items-center gap-1.5 shrink-0">
                                <button type="button" onclick="setGrupoPasePreset(${idx}, 4)" class="px-2 py-1 text-[10px] font-extrabold bg-white hover:bg-fuchsia-100 text-fuchsia-800 border border-fuchsia-200 rounded-lg cursor-pointer">4 cl.</button>
                                <button type="button" onclick="setGrupoPasePreset(${idx}, 8)" class="px-2 py-1 text-[10px] font-extrabold bg-white hover:bg-fuchsia-100 text-fuchsia-800 border border-fuchsia-200 rounded-lg cursor-pointer">8 cl.</button>
                                <button type="button" onclick="setGrupoPasePreset(${idx}, 12)" class="px-2 py-1 text-[10px] font-extrabold bg-white hover:bg-fuchsia-100 text-fuchsia-800 border border-fuchsia-200 rounded-lg cursor-pointer">12 cl.</button>
                            </div>
                        </div>
                        ${clasesGrupoChips}
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                            <label class="block text-[11px] font-bold text-slate-700 mb-1">Grupo de Servicios *</label>
                            <select onchange="onGrupoPaseRowChange(${idx}, this.value)" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-extrabold text-slate-900 focus:ring-2 focus:ring-fuchsia-500 outline-none">
                                ${grupoOptionsHtml}
                            </select>
                        </div>
                        <div>
                            <label class="block text-[11px] font-bold text-slate-700 mb-1">Paquete del Grupo</label>
                            <select onchange="onPaqueteRowChange(${idx}, this)" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-extrabold text-slate-900 focus:ring-2 focus:ring-fuchsia-500 outline-none">
                                ${paqOptionsHtml}
                            </select>
                        </div>
                    </div>
                ` : (isPaseLibre ? `
                    <div class="p-2.5 bg-purple-50/80 border border-purple-200 rounded-xl space-y-2">
                        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <span class="text-[11px] font-bold text-purple-900">🎟️ Aplica automáticamente a <strong>todas</strong> las clases con Pase Libre (sin asignar un solo servicio):</span>
                            <div class="flex items-center gap-1.5 shrink-0">
                                <button type="button" onclick="setPaseLibrePreset(${idx}, 4)" class="px-2 py-1 text-[10px] font-extrabold bg-white hover:bg-purple-100 text-purple-800 border border-purple-200 rounded-lg cursor-pointer">4 cl.</button>
                                <button type="button" onclick="setPaseLibrePreset(${idx}, 8)" class="px-2 py-1 text-[10px] font-extrabold bg-white hover:bg-purple-100 text-purple-800 border border-purple-200 rounded-lg cursor-pointer">8 cl.</button>
                                <button type="button" onclick="setPaseLibrePreset(${idx}, 12)" class="px-2 py-1 text-[10px] font-extrabold bg-white hover:bg-purple-100 text-purple-800 border border-purple-200 rounded-lg cursor-pointer">12 cl.</button>
                            </div>
                        </div>
                        ${clasesLibreChips}
                    </div>
                    <div>
                        <label class="block text-[11px] font-bold text-slate-700 mb-1">Paquete de Pase Libre</label>
                        <select onchange="onPaqueteRowChange(${idx}, this)" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-extrabold text-slate-900 focus:ring-2 focus:ring-purple-500 outline-none">
                            ${paqOptionsHtml}
                        </select>
                    </div>
                ` : `
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                            <label class="block text-[11px] font-bold text-slate-700 mb-1">Servicio Exclusivo *</label>
                            <select onchange="onServicioRowChange(${idx}, this.value)" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-extrabold text-slate-900 focus:ring-2 focus:ring-orange-500 outline-none">
                                ${servOptionsHtml}
                            </select>
                        </div>
                        <div>
                            <label class="block text-[11px] font-bold text-slate-700 mb-1">Paquete del Servicio</label>
                            <select onchange="onPaqueteRowChange(${idx}, this)" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-extrabold text-slate-900 focus:ring-2 focus:ring-orange-500 outline-none">
                                ${paqOptionsHtml}
                            </select>
                        </div>
                    </div>
                `)}

                <!-- Grilla de Clases y Vencimiento -->
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                        <label class="block text-[11px] font-bold text-slate-700 mb-1">Clases / Créditos Acreditados *</label>
                        <div class="relative">
                            <input type="number" min="0" value="${pasesDisp}" oninput="onManualPasesRowInput(${idx}, this.value)" class="w-full bg-slate-50 border border-slate-200 rounded-xl pl-3.5 pr-12 py-2 text-xs font-extrabold text-slate-900 focus:ring-2 focus:ring-orange-500 outline-none" required>
                            <span class="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400 uppercase tracking-wider">clases</span>
                        </div>
                    </div>
                    <div>
                        <label class="block text-[11px] font-bold text-slate-700 mb-1">Fecha de Vencimiento del Pase</label>
                        <input type="date" value="${vencVal}" onchange="onVencimientoRowInput(${idx}, this.value)" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 focus:ring-2 focus:ring-orange-500 outline-none">
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

function agregarFilaServicioAlumno(data = null) {
    if (!data && Array.isArray(allServicios) && allServicios.length > 0 && serviciosAlumnoEnEdicion.length >= allServicios.length) {
        if (typeof showToast === 'function') showToast('Ya asignaste todos los servicios de Cupos/Alumnos disponibles.', 'warning');
        return;
    }
    if (data) {
        serviciosAlumnoEnEdicion.push(data);
    } else {
        // Encontrar un servicio no asignado todavía o el primero disponible
        let nuevoServId = '';
        let nuevoServNombre = '';
        if (allServicios.length > 0) {
            const yaAsignados = serviciosAlumnoEnEdicion.map(s => String(s.id_servicio));
            const disponible = allServicios.find(s => !yaAsignados.includes(String(s.id)));
            const selServ = disponible || allServicios[0];
            nuevoServId = selServ.id;
            nuevoServNombre = selServ.nombre;
        }

        const pkgs = obtenerPaquetesDeServicio(nuevoServId);
        let cuposIni = 8;
        let etiquetaIni = '';
        if (pkgs.length > 0) {
            cuposIni = parseInt(pkgs[0].cupos, 10);
            etiquetaIni = pkgs[0].etiqueta || `Pase ${cuposIni} Clases`;
        }

        const defaultDate = new Date();
        defaultDate.setDate(defaultDate.getDate() + 30);

        serviciosAlumnoEnEdicion.push({
            id_servicio: nuevoServId,
            servicio: nuevoServNombre,
            etiqueta_pase: etiquetaIni,
            pases_disponibles: cuposIni,
            pases_totales: cuposIni,
            fecha_vencimiento: defaultDate.toISOString().split('T')[0],
            es_manual: false
        });
    }

    renderServiciosAlumnoRows();
}

function eliminarFilaServicioAlumno(idx) {
    if (serviciosAlumnoEnEdicion.length <= 1) return;
    serviciosAlumnoEnEdicion.splice(idx, 1);
    renderServiciosAlumnoRows();
}

function setPaseLibrePreset(idx, qty) {
    if (!serviciosAlumnoEnEdicion[idx]) return;
    serviciosAlumnoEnEdicion[idx].pases_disponibles = qty;
    serviciosAlumnoEnEdicion[idx].pases_totales = qty;
    serviciosAlumnoEnEdicion[idx].etiqueta_pase = `Pase Libre ${qty} Clases`;
    serviciosAlumnoEnEdicion[idx].es_manual = true;
    renderServiciosAlumnoRows();
}

function onServicioRowChange(idx, newServId) {
    if (!serviciosAlumnoEnEdicion[idx]) return;

    if (String(newServId) === '0') {
        const curPases = parseInt(serviciosAlumnoEnEdicion[idx].pases_disponibles, 10) || 8;
        serviciosAlumnoEnEdicion[idx].id_servicio = 0;
        serviciosAlumnoEnEdicion[idx].servicio = 'Pase Libre (Todas las Clases)';
        serviciosAlumnoEnEdicion[idx].es_pase_libre = true;
        serviciosAlumnoEnEdicion[idx].etiqueta_pase = `Pase Libre ${curPases} Clases`;
        serviciosAlumnoEnEdicion[idx].pases_disponibles = curPases;
        serviciosAlumnoEnEdicion[idx].pases_totales = Math.max(curPases, parseInt(serviciosAlumnoEnEdicion[idx].pases_totales, 10) || curPases);
        serviciosAlumnoEnEdicion[idx].es_manual = true;
        renderServiciosAlumnoRows();
        return;
    }

    const serv = allServicios.find(s => s.id == newServId);
    serviciosAlumnoEnEdicion[idx].id_servicio = newServId ? parseInt(newServId, 10) : null;
    serviciosAlumnoEnEdicion[idx].servicio = serv ? serv.nombre : '';
    serviciosAlumnoEnEdicion[idx].es_pase_libre = false;

    const pkgs = obtenerPaquetesDeServicio(newServId);
    if (pkgs.length > 0) {
        const p0 = pkgs[0];
        const c = parseInt(p0.cupos, 10);
        serviciosAlumnoEnEdicion[idx].pases_disponibles = c;
        serviciosAlumnoEnEdicion[idx].pases_totales = c;
        serviciosAlumnoEnEdicion[idx].etiqueta_pase = p0.etiqueta || `Pase ${c} Clases`;
        serviciosAlumnoEnEdicion[idx].es_pase_libre = Boolean(p0.es_pase_libre);
        serviciosAlumnoEnEdicion[idx].es_manual = false;
    } else {
        serviciosAlumnoEnEdicion[idx].pases_disponibles = 4;
        serviciosAlumnoEnEdicion[idx].pases_totales = 4;
        serviciosAlumnoEnEdicion[idx].etiqueta_pase = 'Manual';
        serviciosAlumnoEnEdicion[idx].es_pase_libre = false;
        serviciosAlumnoEnEdicion[idx].es_manual = true;
    }

    renderServiciosAlumnoRows();
}

function onAlcancePaseRowChange(idx, val) {
    if (!serviciosAlumnoEnEdicion[idx]) return;
    serviciosAlumnoEnEdicion[idx].es_pase_libre = (val === 'libre');
    renderServiciosAlumnoRows();
}

function onPaqueteRowChange(idx, selectEl) {
    if (!serviciosAlumnoEnEdicion[idx] || !selectEl) return;

    const val = selectEl.value;
    if (val === 'manual') {
        serviciosAlumnoEnEdicion[idx].es_manual = true;
        serviciosAlumnoEnEdicion[idx].etiqueta_pase = 'Manual';
        renderServiciosAlumnoRows();
    } else if (val) {
        const selectedOpt = selectEl.options[selectEl.selectedIndex];
        const etq = selectedOpt ? selectedOpt.getAttribute('data-etiqueta') : '';
        const isLibre = selectedOpt ? selectedOpt.getAttribute('data-pase-libre') === '1' : false;
        const cupos = parseInt(val, 10);

        serviciosAlumnoEnEdicion[idx].es_manual = false;
        serviciosAlumnoEnEdicion[idx].pases_disponibles = cupos;
        serviciosAlumnoEnEdicion[idx].pases_totales = cupos;
        serviciosAlumnoEnEdicion[idx].etiqueta_pase = etq || `Pase ${cupos} Clases`;
        serviciosAlumnoEnEdicion[idx].es_pase_libre = isLibre;
        renderServiciosAlumnoRows();
    }
}

function onManualPasesRowInput(idx, val) {
    if (!serviciosAlumnoEnEdicion[idx]) return;
    const num = Math.max(0, parseInt(val || 0, 10));
    serviciosAlumnoEnEdicion[idx].pases_disponibles = num;
    serviciosAlumnoEnEdicion[idx].pases_totales = num;
}

function onVencimientoRowInput(idx, val) {
    if (!serviciosAlumnoEnEdicion[idx]) return;
    serviciosAlumnoEnEdicion[idx].fecha_vencimiento = val || null;
}

function openModalCliente(cliente = null) {
    if (!isPremiumAccount) {
        showPremiumModalNotice();
        return;
    }
    if (!cliente && (!Array.isArray(allServicios) || allServicios.length === 0)) {
        if (typeof window.showConfirm === 'function') {
            window.showConfirm(
                'Sin servicios de Cupos/Alumnos',
                'No tenés ningún servicio configurado con la modalidad <strong>Cupos / Portal de Alumnos</strong>. Para poder cargar un alumno, primero creá al menos un servicio con esa modalidad.',
                'Ir a Servicios',
                'bg-primary hover:bg-primary/90',
                () => { window.location.href = 'servicios.html'; }
            );
        } else if (typeof showToast === 'function') {
            showToast('Primero debés crear un servicio configurado para Cupos/Alumnos en la sección Servicios.', 'warning');
        }
        return;
    }
    const form = document.getElementById('formCliente');
    if (form) form.reset();

    poblarServiciosDropdowns();
    serviciosAlumnoEnEdicion = [];

    const defaultDate = new Date();
    defaultDate.setDate(defaultDate.getDate() + 30);
    const defaultDateStr = defaultDate.toISOString().split('T')[0];

    if (cliente) {
        document.getElementById('modalClienteTitle').textContent = 'Editar Alumno';
        document.getElementById('clienteId').value = cliente.id;
        document.getElementById('clienteNombre').value = cliente.nombre_completo || '';
        document.getElementById('clienteEmail').value = cliente.email || '';
        document.getElementById('clienteTelefono').value = cliente.telefono || '';
        document.getElementById('clienteNotas').value = cliente.notas || '';

        // Cargar múltiples servicios del alumno si existen en servicios_pases_json
        let sList = [];
        try {
            if (typeof cliente.servicios_pases_json === 'string' && cliente.servicios_pases_json.trim()) {
                sList = JSON.parse(cliente.servicios_pases_json || '[]');
            } else if (Array.isArray(cliente.servicios_pases_json)) {
                sList = cliente.servicios_pases_json;
            }
        } catch(e) { sList = []; }

        if (Array.isArray(sList) && sList.length > 0) {
            serviciosAlumnoEnEdicion = sList.map(s => ({
                id_servicio: s.id_servicio,
                servicio: s.servicio || (allServicios.find(x => x.id == s.id_servicio)?.nombre || ''),
                grupo_pase: s.grupo_pase || '',
                es_pase_libre: Boolean(s.es_pase_libre),
                etiqueta_pase: s.etiqueta_pase || '',
                pases_disponibles: s.pases_disponibles !== undefined ? parseInt(s.pases_disponibles, 10) : 0,
                pases_totales: s.pases_totales !== undefined ? parseInt(s.pases_totales, 10) : (s.pases_disponibles || 0),
                fecha_vencimiento: s.fecha_vencimiento || cliente.fecha_vencimiento || defaultDateStr,
                es_manual: false
            }));
        } else if (cliente.id_servicio || cliente.servicio) {
            let sId = cliente.id_servicio || '';
            if (!sId && cliente.servicio) {
                const found = allServicios.find(s => s.nombre.toLowerCase().trim() === cliente.servicio.toLowerCase().trim());
                if (found) sId = found.id;
            }
            serviciosAlumnoEnEdicion = [{
                id_servicio: sId ? parseInt(sId, 10) : null,
                servicio: cliente.servicio || (allServicios.find(x => x.id == sId)?.nombre || ''),
                etiqueta_pase: '',
                pases_disponibles: cliente.pases_disponibles !== undefined ? parseInt(cliente.pases_disponibles, 10) : 0,
                pases_totales: cliente.pases_totales !== undefined ? parseInt(cliente.pases_totales, 10) : (cliente.pases_disponibles || 0),
                fecha_vencimiento: cliente.fecha_vencimiento || defaultDateStr,
                es_manual: false
            }];
        } else {
            // Sin servicio previo: crear una fila limpia
            agregarFilaServicioAlumno();
        }
    } else {
        document.getElementById('modalClienteTitle').textContent = 'Cargar Nuevo Alumno';
        document.getElementById('clienteId').value = '';
        agregarFilaServicioAlumno();
    }

    renderServiciosAlumnoRows();

    const modal = document.getElementById('modalCliente');
    if (modal) modal.classList.remove('hidden');
}

function closeModalCliente() {
    const modal = document.getElementById('modalCliente');
    if (modal) modal.classList.add('hidden');
    serviciosAlumnoEnEdicion = [];
}

function guardarCliente(e) {
    e.preventDefault();
    if (!isPremiumAccount) {
        showPremiumModalNotice();
        return;
    }
    const btn = document.getElementById('btnGuardarCliente');
    if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }

    // Asegurar que al menos un servicio tenga id_servicio seleccionado (o Pase Libre id_servicio === 0) si hay servicios en la cuenta
    if (allServicios.length > 0) {
        const algunValido = serviciosAlumnoEnEdicion.some(s => s.id_servicio === 0 || s.id_servicio === '0' || Boolean(s.es_pase_libre) || Boolean(s.id_servicio));
        if (!algunValido) {
            if (btn) { btn.disabled = false; btn.textContent = 'Guardar Alumno'; }
            if (typeof showToast === 'function') showToast('Debes seleccionar al menos un servicio o Pase Libre para asignar al alumno.', 'error');
            return;
        }
    }

    // Filtrar servicios vacíos sin servicio seleccionado si hay más de 1
    const serviciosFiltrados = serviciosAlumnoEnEdicion.filter(s => s.id_servicio === 0 || s.id_servicio === '0' || Boolean(s.es_pase_libre) || Boolean(s.id_servicio) || serviciosAlumnoEnEdicion.length === 1);

    const payload = {
        id: document.getElementById('clienteId')?.value || null,
        nombre_completo: document.getElementById('clienteNombre')?.value || '',
        email: document.getElementById('clienteEmail')?.value || '',
        telefono: document.getElementById('clienteTelefono')?.value || '',
        notas: document.getElementById('clienteNotas')?.value || '',
        servicios_asignados: serviciosFiltrados
    };

    fetch('backend/gestionar_clientes.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    })
    .then(r => r.json())
    .then(d => {
        if (btn) { btn.disabled = false; btn.textContent = 'Guardar Alumno'; }
        if (d.success) {
            closeModalCliente();
            if (typeof showToast === 'function') showToast(payload.id ? 'Alumno actualizado con éxito.' : 'Nuevo alumno cargado con éxito.', 'success');
            cargarClientes();
        } else {
            if (typeof showToast === 'function') showToast(d.error || 'Error al guardar alumno', 'error');
        }
    })
    .catch(err => {
        if (btn) { btn.disabled = false; btn.textContent = 'Guardar Alumno'; }
        console.error('Error:', err);
    });
}

function filtrarAlumnos() {
    renderTablaAlumnos();
}

function filtrarEstado(estado) {
    filtroActual = estado;
    ['btnFiltroTodos', 'btnFiltroActivos', 'btnFiltroSinPases', 'btnFiltroVencidos'].forEach(id => {
        const btn = document.getElementById(id);
        if (btn) btn.className = 'px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 transition-all';
    });

    if (estado === 'todos') document.getElementById('btnFiltroTodos').className = 'px-3.5 py-2 rounded-xl text-xs font-extrabold bg-slate-900 text-white shadow-sm transition-all';
    if (estado === 'activo') document.getElementById('btnFiltroActivos').className = 'px-3.5 py-2 rounded-xl text-xs font-extrabold bg-emerald-600 text-white shadow-sm transition-all';
    if (estado === 'sin_pases') document.getElementById('btnFiltroSinPases').className = 'px-3.5 py-2 rounded-xl text-xs font-extrabold bg-amber-600 text-white shadow-sm transition-all';
    if (estado === 'vencido') document.getElementById('btnFiltroVencidos').className = 'px-3.5 py-2 rounded-xl text-xs font-extrabold bg-rose-600 text-white shadow-sm transition-all';

    renderTablaAlumnos();
}

function editarCliente(id) {
    const cliente = allClientes.find(c => c.id == id);
    if (cliente) openModalCliente(cliente);
}

let clienteIdAEliminar = null;

function eliminarCliente(id, nombre) {
    if (!isPremiumAccount) {
        showPremiumModalNotice();
        return;
    }
    clienteIdAEliminar = id;
    const inputId = document.getElementById('deleteAlumnoId');
    const txtNombre = document.getElementById('deleteAlumnoNombreText');
    const modal = document.getElementById('modalConfirmDeleteAlumno');

    if (inputId) inputId.value = id;
    if (txtNombre) txtNombre.innerHTML = escapeHtml(nombre);

    if (modal) {
        modal.classList.remove('hidden');
    } else {
        ejecutarEliminarAlumno(id);
    }
}

function closeModalConfirmDeleteAlumno() {
    clienteIdAEliminar = null;
    const modal = document.getElementById('modalConfirmDeleteAlumno');
    if (modal) modal.classList.add('hidden');
}

function ejecutarEliminarAlumno(idOverride = null) {
    const id = idOverride || clienteIdAEliminar || document.getElementById('deleteAlumnoId')?.value;
    if (!id) return;

    const btn = document.getElementById('btnConfirmDeleteAlumno');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<span class="material-symbols-outlined text-[18px] animate-spin">progress_activity</span> Eliminando...`;
    }

    fetch('backend/gestionar_clientes.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `action=delete&id=${encodeURIComponent(id)}`
    })
    .then(r => r.json())
    .then(d => {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = `<span class="material-symbols-outlined text-[18px]">delete</span> Sí, Eliminar`;
        }
        closeModalConfirmDeleteAlumno();
        if (d.success) {
            if (typeof showToast === 'function') showToast('Alumno eliminado correctamente.', 'success');
            cargarClientes();
        } else {
            if (typeof showToast === 'function') showToast(d.error || 'Error al eliminar alumno', 'error');
        }
    })
    .catch(err => {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = `<span class="material-symbols-outlined text-[18px]">delete</span> Sí, Eliminar`;
        }
        closeModalConfirmDeleteAlumno();
        console.error('Error al eliminar alumno:', err);
        if (typeof showToast === 'function') showToast('Error al conectar con el servidor para eliminar.', 'error');
    });
}

// -------------------------------------------------------------
// MODAL RECARGA RÁPIDA DE PASES (CON SOPORTE MULTI-SERVICIO)
// -------------------------------------------------------------
let currentAddPasesCliente = null;

function openModalAddPases(id, nombreOverride = null) {
    if (!isPremiumAccount) {
        showPremiumModalNotice();
        return;
    }

    const cliente = allClientes.find(c => c.id == id);
    if (!cliente) return;
    currentAddPasesCliente = cliente;

    const alumnoNombre = cliente.nombre_completo || (nombreOverride || '');
    document.getElementById('addPasesClienteId').value = id;
    document.getElementById('addPasesNombreAlumno').textContent = `Alumno: ${alumnoNombre}`;

    // Obtener servicios asignados al alumno
    let sList = [];
    try {
        if (typeof cliente.servicios_pases_json === 'string' && cliente.servicios_pases_json.trim()) {
            sList = JSON.parse(cliente.servicios_pases_json || '[]');
        } else if (Array.isArray(cliente.servicios_pases_json)) {
            sList = cliente.servicios_pases_json;
        }
    } catch(e) { sList = []; }

    const selectorContainer = document.getElementById('addPasesSelectorServicioContainer');
    const selectServ = document.getElementById('addPasesServicioSelect');

    let targetServId = null;

    const visibleServList = isProfUsuario ? sList.filter(s => allServicios.some(a => String(a.id) === String(s.id_servicio))) : sList;
    if (Array.isArray(visibleServList) && visibleServList.length > 1) {
        // Alumno con múltiples servicios asignados: mostrar selector de servicio
        if (selectorContainer && selectServ) {
            let optsHtml = '';
            visibleServList.forEach((s, idx) => {
                const sNom = s.servicio || (allServicios.find(x => x.id == s.id_servicio)?.nombre || `Servicio ${idx + 1}`);
                const pDisp = s.pases_disponibles ?? 0;
                const pTot = s.pases_totales ?? pDisp;
                optsHtml += `<option value="${s.id_servicio}">${escapeHtml(sNom)} (${pDisp}/${pTot} clases)</option>`;
            });
            selectServ.innerHTML = optsHtml;
            selectorContainer.classList.remove('hidden');
            targetServId = visibleServList[0].id_servicio;
        }
    } else {
        if (selectorContainer) selectorContainer.classList.add('hidden');
        if (sList.length === 1 && sList[0].id_servicio) {
            targetServId = visibleServList[0].id_servicio;
        } else {
            if (!isProfUsuario || (cliente.id_servicio && allServicios.some(a => String(a.id) === String(cliente.id_servicio)))) {
                targetServId = cliente.id_servicio || null;
            }
        }
    }

    renderAddPasesUI(cliente, targetServId);

    // Reset sección manual
    const sec = document.getElementById('sectionCustomPases');
    if (sec) sec.classList.add('hidden');
    const inp = document.getElementById('inputCustomPases');
    if (inp) inp.value = '';

    const modal = document.getElementById('modalAddPases');
    if (modal) modal.classList.remove('hidden');
}

function onAddPasesServicioSelectedChange() {
    const selectServ = document.getElementById('addPasesServicioSelect');
    const targetServId = selectServ ? selectServ.value : null;
    if (currentAddPasesCliente) {
        renderAddPasesUI(currentAddPasesCliente, targetServId);
    }
}

function renderAddPasesUI(cliente, targetServId) {
    // Buscar datos del servicio seleccionado dentro del alumno o de allServicios
    let servItemInAlumno = null;
    try {
        let sList = [];
        if (typeof cliente.servicios_pases_json === 'string' && cliente.servicios_pases_json.trim()) {
            sList = JSON.parse(cliente.servicios_pases_json || '[]');
        } else if (Array.isArray(cliente.servicios_pases_json)) {
            sList = cliente.servicios_pases_json;
        }
        if (Array.isArray(sList) && sList.length > 0) {
            servItemInAlumno = sList.find(s => String(s.id_servicio) === String(targetServId)) || sList[0];
        }
    } catch(e) {}

    let serv = targetServId ? allServicios.find(s => String(s.id) === String(targetServId)) : null;
    if (!serv && cliente.servicio) {
        serv = allServicios.find(s => s.nombre.toLowerCase().trim() === cliente.servicio.toLowerCase().trim());
    }

    const elServicio = document.getElementById('addPasesServicioAlumno');
    if (elServicio) {
        if (serv) {
            elServicio.innerHTML = `Servicio: <strong class="text-slate-700">${escapeHtml(serv.nombre)}</strong>`;
        } else if (servItemInAlumno && servItemInAlumno.servicio) {
            elServicio.innerHTML = `Servicio: <strong class="text-slate-700">${escapeHtml(servItemInAlumno.servicio)}</strong>`;
        } else if (cliente.servicio) {
            elServicio.innerHTML = `Servicio: <strong class="text-slate-700">${escapeHtml(cliente.servicio)}</strong>`;
        } else {
            elServicio.innerHTML = `Servicio: <span class="text-slate-400 italic">General / No asignado</span>`;
        }
    }

    // Mostrar estado y balance actual del servicio seleccionado o general
    const elBalance = document.getElementById('addPasesBalanceActualText');
    if (elBalance) {
        const disp = servItemInAlumno ? servItemInAlumno.pases_disponibles : cliente.pases_disponibles;
        const tot = servItemInAlumno ? (servItemInAlumno.pases_totales || servItemInAlumno.pases_disponibles) : (cliente.pases_totales || cliente.pases_disponibles);
        elBalance.innerHTML = `${disp} <span class="text-xs font-semibold text-slate-400">de ${tot} clases</span>`;
    }

    const elVenc = document.getElementById('addPasesVencimientoActualText');
    if (elVenc) {
        const venc = servItemInAlumno && servItemInAlumno.fecha_vencimiento ? servItemInAlumno.fecha_vencimiento : cliente.fecha_vencimiento;
        elVenc.textContent = venc ? formatearFecha(venc) : 'Sin vencimiento';
    }

    // Poblar botones dinámicos de pases del servicio
    const containerBotones = document.getElementById('addPasesBotonesContainer');
    if (containerBotones) {
        let botones = [];

        if (serv) {
            let pkgs = [];
            try {
                if (typeof serv.precios_paquetes_json === 'string') {
                    pkgs = JSON.parse(serv.precios_paquetes_json || '[]');
                } else if (Array.isArray(serv.precios_paquetes_json)) {
                    pkgs = serv.precios_paquetes_json;
                }
            } catch(e) { pkgs = []; }

            if (Array.isArray(pkgs)) {
                pkgs.forEach(p => {
                    const c = parseInt(p.cupos ?? p.pases ?? p.clases ?? 0, 10);
                    if (c > 0 && !botones.some(b => b.cupos === c)) {
                        const precioFmt = p.precio ? `$${parseFloat(p.precio).toLocaleString('es-AR')}` : '';
                        const etqFmt = (p.etiqueta || p.nombre || '').trim() || (precioFmt ? precioFmt : 'Paquete');
                        botones.push({
                            cupos: c,
                            label: `+${c}`,
                            sub: etqFmt,
                            color: 'purple'
                        });
                    }
                });
            }
        }

        let botonesHtml = '';

        if (!serv && !servItemInAlumno) {
            botonesHtml += `
                <div class="col-span-2 p-3 bg-amber-50 border border-amber-200 rounded-xl mb-1 text-center">
                    <p class="text-xs text-amber-800 font-bold mb-1">Este alumno no tiene servicio asignado.</p>
                    <button type="button" onclick="closeModalAddPases(); editarCliente(${cliente.id});" class="text-xs text-orange-600 hover:text-orange-700 font-extrabold underline inline-flex items-center gap-1 cursor-pointer">
                        <span class="material-symbols-outlined text-[14px]">edit</span> Asignar servicio ahora
                    </button>
                </div>
            `;
        } else if (isProfUsuario && !serv) {
            containerBotones.innerHTML = `<div class="col-span-2 p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-center"><p class="text-xs text-amber-900 font-bold">Solo podés cargar pases en tus propios servicios configurados para Cupos/Alumnos.</p></div>`;
            return;
        } else if (botones.length === 0) {
            botonesHtml += `
                <div class="col-span-2 p-3 bg-slate-50 border border-slate-200 rounded-xl mb-1 text-center">
                    <p class="text-xs text-slate-500 font-medium">El servicio no tiene paquetes de clases configurados.</p>
                    <p class="text-[11px] text-slate-400 mt-0.5">Podés ingresar la cantidad deseada con el botón Carga Manual.</p>
                </div>
            `;
        }

        if (botones.length > 0) {
            botonesHtml += botones.map(b => `
                <button type="button" onclick="confirmAddPases(${b.cupos})" class="p-3 rounded-2xl border-2 border-slate-200 hover:border-emerald-500 hover:bg-emerald-50 text-slate-800 font-extrabold text-sm transition-all flex flex-col items-center gap-0.5 group cursor-pointer">
                    <span class="text-base text-emerald-600 group-hover:scale-110 transition-transform">${b.label}</span>
                    <span class="text-[10px] font-bold text-slate-500 truncate max-w-full">${escapeHtml(b.sub)}</span>
                </button>
            `).join('');
        }

        // Botón Carga Manual
        const colSpanClass = (botones.length === 0) ? 'col-span-2' : '';
        botonesHtml += `
            <button type="button" onclick="toggleCustomPasesInput()" id="btnToggleCustomPases" class="${colSpanClass} p-3 rounded-2xl border-2 border-slate-200 hover:border-orange-500 hover:bg-orange-50 text-slate-800 font-extrabold text-sm transition-all flex flex-col items-center justify-center gap-0.5 group cursor-pointer">
                <span class="text-base text-orange-600 group-hover:scale-110 transition-transform">+Otro</span>
                <span class="text-[10px] font-bold text-slate-500 uppercase">Carga Manual</span>
            </button>
        `;

        containerBotones.innerHTML = botonesHtml;
    }
}

function closeModalAddPases() {
    currentAddPasesCliente = null;
    const modal = document.getElementById('modalAddPases');
    if (modal) modal.classList.add('hidden');
    const sec = document.getElementById('sectionCustomPases');
    if (sec) sec.classList.add('hidden');
}

function toggleCustomPasesInput() {
    const sec = document.getElementById('sectionCustomPases');
    const inp = document.getElementById('inputCustomPases');
    if (sec) {
        sec.classList.toggle('hidden');
        if (!sec.classList.contains('hidden') && inp) {
            inp.focus();
        }
    }
}

function submitCustomPases() {
    const inp = document.getElementById('inputCustomPases');
    const val = parseInt(inp ? inp.value : 0, 10);
    if (!val || val <= 0) {
        if (typeof showToast === 'function') {
            showToast('Por favor, ingresa una cantidad válida de clases (mayor a 0).', 'error');
        }
        if (inp) inp.focus();
        return;
    }
    confirmAddPases(val);
}

function confirmAddPases(cant) {
    const id = document.getElementById('addPasesClienteId')?.value;
    if (!id || !cant) return;

    const selectServ = document.getElementById('addPasesServicioSelect');
    const targetServId = selectServ && !selectServ.closest('#addPasesSelectorServicioContainer')?.classList.contains('hidden') ? selectServ.value : null;

    fetch('backend/gestionar_clientes.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'add_pases', id: id, cantidad: cant, id_servicio: targetServId })
    })
    .then(r => r.json())
    .then(d => {
        closeModalAddPases();
        if (d.success) {
            if (typeof showToast === 'function') showToast(d.message || `Se sumaron +${cant} clases al alumno.`, 'success');
            cargarClientes();
        } else {
            if (typeof showToast === 'function') showToast(d.error || 'Error al agregar clases', 'error');
        }
    })
    .catch(err => {
        closeModalAddPases();
        console.error('Error al agregar clases:', err);
        if (typeof showToast === 'function') showToast('Error al conectar con el servidor.', 'error');
    });
}

function promptCustomPases() {
    // Compatibilidad en caso de llamada residual
    toggleCustomPasesInput();
}

function formatearFecha(f) {
    if (!f) return '';
    const parts = f.split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return f;
}

function escapeHtml(str) {
    return String(str || '').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function poblarPaquetesInviteDropdown(servVal) {
    const pkgContainer = document.getElementById('inviteModalPaqueteContainer');
    const selPkg = document.getElementById('inviteModalPaquete');
    const manualContainer = document.getElementById('inviteModalManualPasesContainer');
    const manualInput = document.getElementById('inviteModalPasesManual');
    if (!pkgContainer || !selPkg) return;

    let pkgs = [];
    if (typeof servVal === 'string' && servVal.startsWith('grupo:')) {
        const gName = servVal.slice(6).trim().toLowerCase();
        const gObj = obtenerGruposDePases().find(g => g.nombre.toLowerCase() === gName);
        pkgs = gObj ? gObj.paquetes : [];
    } else if (String(servVal) === '0') {
        pkgs = obtenerPaquetesPaseLibreCompartidos();
    } else if (servVal) {
        pkgs = obtenerPaquetesDeServicio(servVal);
    }

    if (!servVal) {
        selPkg.innerHTML = '<option value="">-- Seleccionar Paquete --</option>';
        pkgContainer.classList.add('hidden');
        if (manualContainer) manualContainer.classList.add('hidden');
        return;
    }

    if (pkgs.length === 0) {
        selPkg.innerHTML = '<option value="">-- Sin paquetes configurados --</option>';
        pkgContainer.classList.add('hidden');
        if (manualContainer) manualContainer.classList.remove('hidden');
        return;
    }

    let html = '<option value="">-- Seleccionar Paquete --</option>';
    pkgs.forEach(p => {
        const precioFmt = p.precio ? ` - $${parseFloat(p.precio).toLocaleString('es-AR')}` : '';
        const lbl = p.etiqueta ? `${p.etiqueta} (${p.cupos} clases${precioFmt})` : `Paquete ${p.cupos} clases${precioFmt}`;
        html += `<option value="${p.cupos}" data-etiqueta="${escapeHtml(p.etiqueta || '')}">${escapeHtml(lbl)}</option>`;
    });
    html += '<option value="manual">✍️ Cantidad personalizada de clases</option>';
    selPkg.innerHTML = html;
    if (pkgs.length === 1) {
        selPkg.selectedIndex = 1;
    }
    pkgContainer.classList.remove('hidden');
    if (manualContainer) manualContainer.classList.add('hidden');
    if (manualInput) manualInput.value = '';
}

function onInvitePaqueteChange() {
    const selPkg = document.getElementById('inviteModalPaquete');
    const manualContainer = document.getElementById('inviteModalManualPasesContainer');
    if (selPkg && manualContainer) {
        manualContainer.classList.toggle('hidden', selPkg.value !== 'manual');
    }
    actualizarEnlaceUnicoView();
}

function getInviteLinkUrl() {
    const selInvite = document.getElementById('inviteModalServicio');
    const selectedVal = selInvite ? selInvite.value : '';
    if (!negocioRutaUnica || !selectedVal) return '';

    let url = `${window.location.origin}/alumno.html?unirse=${encodeURIComponent(negocioRutaUnica)}`;
    if (selectedVal.startsWith('grupo:')) {
        const gName = selectedVal.slice(6).trim();
        url += `&g=${encodeURIComponent(gName)}`;
    } else {
        url += `&s=${encodeURIComponent(selectedVal)}`;
    }

    const selPkg = document.getElementById('inviteModalPaquete');
    const pkgContainer = document.getElementById('inviteModalPaqueteContainer');
    const manualInput = document.getElementById('inviteModalPasesManual');
    if (selPkg && pkgContainer && !pkgContainer.classList.contains('hidden') && selPkg.value && selPkg.value !== 'manual') {
        url += `&p=${encodeURIComponent(selPkg.value)}`;
        const etq = selPkg.options[selPkg.selectedIndex]?.getAttribute('data-etiqueta') || '';
        if (etq) url += `&pe=${encodeURIComponent(etq)}`;
    } else if (manualInput && parseInt(manualInput.value, 10) > 0) {
        url += `&p=${encodeURIComponent(parseInt(manualInput.value, 10))}`;
    }
    return url;
}

// -------------------------------------------------------------
// MODAL REGISTRAR LLEGADA MANUAL (WALK-IN, DESCUENTA 1 CLASE)
// -------------------------------------------------------------
function openModalRegistrarLlegada(preselectedClienteId = null) {
    if (!isPremiumAccount) {
        showPremiumModalNotice();
        return;
    }
    const selAlu = document.getElementById('llegadaSelectAlumno');
    const selSrv = document.getElementById('llegadaSelectServicio');
    if (!selAlu || !selSrv) return;

    let aluOpts = '<option value="">-- Seleccionar Alumno --</option>';
    allClientes.forEach(c => {
        const disp = parseInt(c.pases_disponibles, 10) || 0;
        aluOpts += `<option value="${c.id}" ${preselectedClienteId && String(c.id) === String(preselectedClienteId) ? 'selected' : ''}>${escapeHtml(c.nombre_completo)} (${disp} ${disp === 1 ? 'clase' : 'clases'})</option>`;
    });
    selAlu.innerHTML = aluOpts;

    let srvOpts = '<option value="">-- Seleccionar Clase / Servicio (opcional) --</option>';
    allServicios.forEach(s => {
        const gTag = (s.grupo_pase || '').trim() ? ` · Grupo ${s.grupo_pase.trim()}` : '';
        srvOpts += `<option value="${s.id}">${escapeHtml(s.nombre)}${escapeHtml(gTag)}</option>`;
    });
    selSrv.innerHTML = srvOpts;

    onLlegadaAlumnoChange();
    const modal = document.getElementById('modalRegistrarLlegada');
    if (modal) modal.classList.remove('hidden');
}

function closeModalRegistrarLlegada() {
    const modal = document.getElementById('modalRegistrarLlegada');
    if (modal) modal.classList.add('hidden');
}

function onLlegadaAlumnoChange() {
    const selAlu = document.getElementById('llegadaSelectAlumno');
    const preview = document.getElementById('llegadaSaldoPreview');
    const valEl = document.getElementById('llegadaSaldoValor');
    const passWrap = document.getElementById('llegadaPassWrap');
    const selPass = document.getElementById('llegadaSelectPase');
    const selSrv = document.getElementById('llegadaSelectServicio');
    if (!selAlu) return;

    const cliente = allClientes.find(c => String(c.id) === String(selAlu.value));
    if (!cliente) {
        if (preview) preview.classList.add('hidden');
        if (passWrap) passWrap.classList.add('hidden');
        return;
    }

    const disp = parseInt(cliente.pases_disponibles, 10) || 0;
    if (preview && valEl) {
        valEl.textContent = `${disp} ${disp === 1 ? 'clase disponible' : 'clases disponibles'}`;
        preview.className = disp > 0
            ? 'p-3 rounded-2xl bg-emerald-50/80 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-2'
            : 'p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-center justify-between gap-2';
        preview.classList.remove('hidden');
    }

    let sList = [];
    try {
        if (typeof cliente.servicios_pases_json === 'string' && cliente.servicios_pases_json.trim()) {
            sList = JSON.parse(cliente.servicios_pases_json || '[]');
        } else if (Array.isArray(cliente.servicios_pases_json)) {
            sList = cliente.servicios_pases_json;
        }
    } catch(e) { sList = []; }

    const activePasses = Array.isArray(sList)
        ? sList.map((p, idx) => ({ ...p, _idx: idx })).filter(p => (parseInt(p.pases_disponibles, 10) || 0) > 0)
        : [];

    if (passWrap && selPass) {
        if (activePasses.length > 1) {
            selPass.innerHTML = activePasses.map(p => {
                const lbl = (p.grupo_pase || '').trim() ? `🏷️ Grupo ${p.grupo_pase.trim()}` : (p.servicio || 'Pase');
                return `<option value="${p._idx}">${escapeHtml(lbl)} (${p.pases_disponibles} disp.)</option>`;
            }).join('');
            passWrap.classList.remove('hidden');
        } else {
            selPass.innerHTML = '';
            passWrap.classList.add('hidden');
        }
    }

    if (selSrv && activePasses.length === 1 && activePasses[0].id_servicio && parseInt(activePasses[0].id_servicio, 10) > 0) {
        selSrv.value = String(activePasses[0].id_servicio);
    }
}

function confirmarRegistrarLlegada() {
    const selAlu = document.getElementById('llegadaSelectAlumno');
    const selSrv = document.getElementById('llegadaSelectServicio');
    const passWrap = document.getElementById('llegadaPassWrap');
    const selPass = document.getElementById('llegadaSelectPase');
    const btn = document.getElementById('btnConfirmRegistrarLlegada');

    const idCliente = selAlu ? parseInt(selAlu.value, 10) : 0;
    if (!idCliente) {
        if (typeof showToast === 'function') showToast('Seleccioná un alumno para registrar su llegada.', 'error');
        return;
    }

    const idServicio = selSrv && selSrv.value ? parseInt(selSrv.value, 10) : 0;
    const passIndex = (passWrap && !passWrap.classList.contains('hidden') && selPass && selPass.value !== '')
        ? parseInt(selPass.value, 10)
        : '';

    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span class="material-symbols-outlined animate-spin text-[18px]">sync</span> Registrando...';
    }

    fetch('backend/gestionar_clientes.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            action: 'registrar_llegada',
            id_cliente: idCliente,
            id_servicio: idServicio,
            pass_index: passIndex
        })
    })
    .then(r => r.json())
    .then(d => {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<span class="material-symbols-outlined text-[18px]">check_circle</span> <span>Descontar 1 Clase</span>';
        }
        if (d.success) {
            closeModalRegistrarLlegada();
            if (typeof showToast === 'function') showToast(d.message || 'Llegada registrada y 1 clase descontada.', 'success');
            cargarClientes();
        } else {
            if (typeof showToast === 'function') showToast(d.error || 'No se pudo registrar la llegada.', 'error');
        }
    })
    .catch(err => {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<span class="material-symbols-outlined text-[18px]">check_circle</span> <span>Descontar 1 Clase</span>';
        }
        console.error('Error al registrar llegada:', err);
        if (typeof showToast === 'function') showToast('Error de conexión al registrar la llegada.', 'error');
    });
}

function actualizarEnlaceUnicoView() {
    const elModal = document.getElementById('modalInputEnlaceUnicoText');
    const selInvite = document.getElementById('inviteModalServicio');
    const selectedServId = selInvite ? selInvite.value : '';

    if (!selectedServId) {
        if (elModal) elModal.textContent = 'Seleccioná un servicio arriba para generar el enlace...';
        return;
    }

    if (negocioRutaUnica) {
        const selPkg = document.getElementById('inviteModalPaquete');
    const pkgContainer = document.getElementById('inviteModalPaqueteContainer');
    if (pkgContainer && !pkgContainer.classList.contains('hidden') && selPkg && !selPkg.value) {
        if (typeof elModal !== 'undefined' && elModal) {
            elModal.textContent = 'Seleccioná un paquete para generar el enlace...';
        } else {
            if (typeof showToast === 'function') showToast('Debes seleccionar un paquete para generar el enlace de invitación.', 'error');
            selPkg.focus();
        }
        return;
    }
    const fullUrl = getInviteLinkUrl();
        if (elModal) elModal.textContent = fullUrl;
    } else {
        if (elModal) elModal.textContent = 'Enlace no disponible';
    }
}

function openModalInvitarAlumnos() {
    if (!Array.isArray(allServicios) || allServicios.length === 0) {
        if (typeof window.showConfirm === 'function') {
            window.showConfirm(
                'Sin servicios de Cupos/Alumnos',
                'No tenés ningún servicio configurado con la modalidad <strong>Cupos / Portal de Alumnos</strong>. Para poder invitar alumnos, primero creá al menos un servicio con esa modalidad.',
                'Ir a Servicios',
                'bg-primary hover:bg-primary/90',
                () => { window.location.href = 'servicios.html'; }
            );
        } else if (typeof showToast === 'function') {
            showToast('Primero debés crear un servicio configurado para Cupos/Alumnos en la sección Servicios.', 'warning');
        }
        return;
    }
    poblarServiciosDropdowns();
    actualizarEnlaceUnicoView();
    const modal = document.getElementById('modalInvitarAlumnos');
    const selInvite = document.getElementById('inviteModalServicio');
    poblarPaquetesInviteDropdown(selInvite ? selInvite.value : '');
    actualizarEnlaceUnicoView();
    if (modal) modal.classList.remove('hidden');
}

function closeModalInvitarAlumnos() {
    const modal = document.getElementById('modalInvitarAlumnos');
    const selInvite = document.getElementById('inviteModalServicio');
    poblarPaquetesInviteDropdown(selInvite ? selInvite.value : '');
    actualizarEnlaceUnicoView();
    if (modal) modal.classList.add('hidden');
}

function copiarEnlaceUnicoModal() {
    copiarEnlaceUnico();
}

function copiarEnlaceUnico() {
    if (!negocioRutaUnica) return;
    const selInvite = document.getElementById('inviteModalServicio');
    const selectedServId = selInvite ? selInvite.value : '';
    
    if (!selectedServId) {
        if (typeof showToast === 'function') showToast('Debes seleccionar un servicio para generar el enlace de invitación.', 'error');
        if (selInvite) selInvite.focus();
        return;
    }

    const selPkg = document.getElementById('inviteModalPaquete');
    const pkgContainer = document.getElementById('inviteModalPaqueteContainer');
    if (pkgContainer && !pkgContainer.classList.contains('hidden') && selPkg && !selPkg.value) {
        if (typeof elModal !== 'undefined' && elModal) {
            elModal.textContent = 'Seleccioná un paquete para generar el enlace...';
        } else {
            if (typeof showToast === 'function') showToast('Debes seleccionar un paquete para generar el enlace de invitación.', 'error');
            selPkg.focus();
        }
        return;
    }
    const fullUrl = getInviteLinkUrl();
    
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(fullUrl).then(() => {
            if (typeof showToast === 'function') showToast('¡Enlace de registro al servicio copiado al portapapeles!', 'success');
        }).catch(() => fallbackCopiar(fullUrl));
    } else {
        fallbackCopiar(fullUrl);
    }
}

function fallbackCopiar(text) {
    const input = document.createElement('input');
    input.value = text;
    document.body.appendChild(input);
    input.select();
    document.execCommand('copy');
    document.body.removeChild(input);
    if (typeof showToast === 'function') showToast('¡Enlace copiado al portapapeles!', 'success');
}

function compartirWhatsAppEnlaceUnico() {
    if (!negocioRutaUnica) return;
    const selInvite = document.getElementById('inviteModalServicio');
    const selectedServId = selInvite ? selInvite.value : '';

    if (!selectedServId) {
        if (typeof showToast === 'function') showToast('Debes seleccionar un servicio antes de compartir por WhatsApp.', 'error');
        if (selInvite) selInvite.focus();
        return;
    }

    const servObj = selectedServId.startsWith('grupo:') ? null : allServicios.find(s => s.id == selectedServId);
    const servNombre = selectedServId.startsWith('grupo:')
        ? `el Grupo ${selectedServId.slice(6).trim()}`
        : (String(selectedServId) === '0' ? 'Pase Libre' : (servObj ? servObj.nombre : ''));

    const selPkg = document.getElementById('inviteModalPaquete');
    const pkgContainer = document.getElementById('inviteModalPaqueteContainer');
    if (pkgContainer && !pkgContainer.classList.contains('hidden') && selPkg && !selPkg.value) {
        if (typeof elModal !== 'undefined' && elModal) {
            elModal.textContent = 'Seleccioná un paquete para generar el enlace...';
        } else {
            if (typeof showToast === 'function') showToast('Debes seleccionar un paquete para generar el enlace de invitación.', 'error');
            selPkg.focus();
        }
        return;
    }
    const fullUrl = getInviteLinkUrl();
    const nom = negocioNombreUnico || 'nuestro establecimiento';
    const servText = servNombre ? ` para ${servNombre}` : '';
    const msg = `¡Hola! Podés registrarte o anotarte a nuestras clases${servText} en ${nom} a través de este enlace:\n\n${fullUrl}`;
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`, '_blank');
}




/* =========================================================
   MÓDULO DE CLASES Y CUPOS: GRILLA SEMANAL & ASISTENCIA
   ========================================================= */

let activeModuloAlumnosTab = 'padron';
let currentWeekOffset = 0;
let semanaData = {
    fecha_inicio: '',
    fecha_fin: '',
    config: {},
    servicios: [],
    turnos: []
};
let filtroClaseGrilla = 'todos';
let claseActivaModal = null;

function switchModuloAlumnosTab(tabName) {
    activeModuloAlumnosTab = tabName;
    const btnPadron = document.getElementById('tabBtnPadron');
    const btnGrilla = document.getElementById('tabBtnGrilla');
    const vistaPadron = document.getElementById('vistaPadron');
    const vistaGrilla = document.getElementById('vistaGrillaSemanal');

    if (tabName === 'padron') {
        if (btnPadron) {
            btnPadron.className = 'px-5 py-2.5 rounded-xl font-extrabold text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer bg-white text-slate-900 shadow-sm';
        }
        if (btnGrilla) {
            btnGrilla.className = 'px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer text-slate-600 hover:text-slate-900 hover:bg-white/50';
        }
        if (vistaPadron) vistaPadron.classList.remove('hidden');
        if (vistaGrilla) vistaGrilla.classList.add('hidden');
    } else {
        if (btnPadron) {
            btnPadron.className = 'px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer text-slate-600 hover:text-slate-900 hover:bg-white/50';
        }
        if (btnGrilla) {
            btnGrilla.className = 'px-5 py-2.5 rounded-xl font-extrabold text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer bg-white text-slate-900 shadow-sm';
        }
        if (vistaPadron) vistaPadron.classList.add('hidden');
        if (vistaGrilla) vistaGrilla.classList.remove('hidden');

        // Cargar clases de la semana
        cargarClasesSemana();
    }
}

function cambiarSemana(delta) {
    currentWeekOffset += delta;
    cargarClasesSemana();
}

function irSemanaActual() {
    currentWeekOffset = 0;
    cargarClasesSemana();
}

function onFiltroClaseGrillaChange() {
    const sel = document.getElementById('selectFiltroClaseGrilla');
    if (sel) {
        filtroClaseGrilla = sel.value;
        renderGrillaSemanal();
    }
}

function getRangoSemanaDates(offset) {
    const hoy = new Date();
    const dayOfWeek = hoy.getDay(); // 0 = dom, 1 = lun, etc.
    const diffToMonday = (dayOfWeek === 0 ? -6 : 1) - dayOfWeek;
    const lunes = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + diffToMonday + (offset * 7));
    
    const dias = [];
    for (let i = 0; i < 7; i++) {
        const d = new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() + i);
        dias.push(d);
    }
    return dias;
}

function formatLocalDateStr(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

function cargarClasesSemana() {
    const dias = getRangoSemanaDates(currentWeekOffset);
    const fInicio = formatLocalDateStr(dias[0]);
    const fFin = formatLocalDateStr(dias[6]);

    // Actualizar indicador de texto de la semana
    const labelRango = document.getElementById('labelRangoSemana');
    if (labelRango) {
        const opLunes = dias[0].toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
        const opDomingo = dias[6].toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' });
        labelRango.textContent = `Semana del ${opLunes} al ${opDomingo}`;
    }

    const urlParams = new URLSearchParams(window.location.search);
    const rutaFromUrl = urlParams.get('n') || '';
    const rutaFinal = negocioRutaUnica || rutaFromUrl || '';
    const nParam = rutaFinal ? `&n=${encodeURIComponent(rutaFinal)}` : '';

    fetch(`backend/gestionar_clientes.php?action=clases_semana&fecha_inicio=${fInicio}&fecha_fin=${fFin}${nParam}`)
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                semanaData = data;
                poblarFiltroClasesDropdown(data.servicios || []);
                renderGrillaSemanal();
            } else {
                console.error('Error al cargar clases de la semana:', data.error);
                if (typeof showToast === 'function') showToast(data.error || 'Error al cargar grilla de clases', 'error');
            }
        })
        .catch(err => {
            console.error('Error de red al cargar clases de la semana:', err);
        });
}

/* =========================================================
   SISTEMA CROMÁTICO Y VISUAL POR SERVICIO / ACTIVIDAD
   ========================================================= */
const PALETA_SERVICIOS = [
    { 
        id: 'indigo',
        border: 'border-l-indigo-500', 
        bgHeader: 'bg-indigo-50/70 text-indigo-900', 
        bgCard: 'bg-white hover:bg-indigo-50/30',
        badgeServ: 'bg-indigo-50 text-indigo-700 border-indigo-200', 
        dot: 'bg-indigo-500', 
        text: 'text-indigo-700',
        progressBar: 'bg-indigo-500',
        activePill: 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/20'
    },
    { 
        id: 'teal',
        border: 'border-l-teal-500', 
        bgHeader: 'bg-teal-50/70 text-teal-900', 
        bgCard: 'bg-white hover:bg-teal-50/30',
        badgeServ: 'bg-teal-50 text-teal-700 border-teal-200', 
        dot: 'bg-teal-500', 
        text: 'text-teal-700',
        progressBar: 'bg-teal-500',
        activePill: 'bg-teal-600 text-white shadow-sm shadow-teal-600/20'
    },
    { 
        id: 'amber',
        border: 'border-l-amber-500', 
        bgHeader: 'bg-amber-50/70 text-amber-900', 
        bgCard: 'bg-white hover:bg-amber-50/30',
        badgeServ: 'bg-amber-50 text-amber-900 border-amber-200', 
        dot: 'bg-amber-500', 
        text: 'text-amber-700',
        progressBar: 'bg-amber-500',
        activePill: 'bg-amber-600 text-white shadow-sm shadow-amber-600/20'
    },
    { 
        id: 'rose',
        border: 'border-l-rose-500', 
        bgHeader: 'bg-rose-50/70 text-rose-900', 
        bgCard: 'bg-white hover:bg-rose-50/30',
        badgeServ: 'bg-rose-50 text-rose-700 border-rose-200', 
        dot: 'bg-rose-500', 
        text: 'text-rose-700',
        progressBar: 'bg-rose-500',
        activePill: 'bg-rose-600 text-white shadow-sm shadow-rose-600/20'
    },
    { 
        id: 'sky',
        border: 'border-l-sky-500', 
        bgHeader: 'bg-sky-50/70 text-sky-900', 
        bgCard: 'bg-white hover:bg-sky-50/30',
        badgeServ: 'bg-sky-50 text-sky-700 border-sky-200', 
        dot: 'bg-sky-500', 
        text: 'text-sky-700',
        progressBar: 'bg-sky-500',
        activePill: 'bg-sky-600 text-white shadow-sm shadow-sky-600/20'
    },
    { 
        id: 'purple',
        border: 'border-l-purple-500', 
        bgHeader: 'bg-purple-50/70 text-purple-900', 
        bgCard: 'bg-white hover:bg-purple-50/30',
        badgeServ: 'bg-purple-50 text-purple-700 border-purple-200', 
        dot: 'bg-purple-500', 
        text: 'text-purple-700',
        progressBar: 'bg-purple-500',
        activePill: 'bg-purple-600 text-white shadow-sm shadow-purple-600/20'
    }
];

function getServiceColorConfig(serviceId) {
    // Si el servicio tiene un color configurado por el usuario en la BD, lo usamos
    if (semanaData && Array.isArray(semanaData.servicios)) {
        const found = semanaData.servicios.find(s => String(s.id) === String(serviceId));
        if (found && found.color && found.color.startsWith('#')) {
            const hex = found.color;
            return {
                id: 'custom_' + serviceId,
                border: 'border-l-[' + hex + ']',
                customHex: hex,
                bgHeader: 'bg-slate-50 text-slate-800',
                bgCard: 'bg-white',
                badgeServ: 'border-slate-200 text-slate-800',
                dot: 'bg-[' + hex + ']',
                text: 'text-slate-800',
                progressBar: 'bg-[' + hex + ']',
                activePill: 'text-white shadow-sm'
            };
        }
    }

    const num = Math.abs(parseInt(serviceId, 10) || 0);
    return PALETA_SERVICIOS[num % PALETA_SERVICIOS.length];
}

function poblarFiltroClasesDropdown(servicios) {
    const sel = document.getElementById('selectFiltroClaseGrilla');
    if (sel) {
        const currentVal = sel.value || 'todos';
        sel.innerHTML = '<option value="todos">Todas las clases y servicios</option>';

        servicios.forEach(s => {
            const opt = document.createElement('option');
            opt.value = s.id;
            opt.textContent = `${s.nombre_servicio || s.nombre} (Cupo: ${s.cupo_maximo || 1})`;
            sel.appendChild(opt);
        });

        if (currentVal && Array.from(sel.options).some(o => o.value === currentVal)) {
            sel.value = currentVal;
        }
    }

    renderPillsServiciosGrilla(servicios);
}

function renderPillsServiciosGrilla(servicios) {
    const container = document.getElementById('pillsServiciosGrilla');
    if (!container) return;

    const turnos = (semanaData && Array.isArray(semanaData.turnos)) ? semanaData.turnos : [];
    const totalInscriptosSemana = turnos.length;

    let html = '';

    // Píldora: Todas las actividades
    const isAllActive = (filtroClaseGrilla === 'todos');
    const allBtnClass = isAllActive 
        ? 'bg-slate-900 text-white shadow-sm font-black' 
        : 'bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold';

    html += `
        <button type="button" onclick="filtrarPorPillServicio('todos')" class="px-3.5 py-1.5 rounded-xl text-xs flex items-center gap-1.5 transition-all shrink-0 cursor-pointer ${allBtnClass}">
            <span class="material-symbols-outlined text-[15px]">apps</span>
            <span>Todas las Actividades</span>
            <span class="ml-1 px-1.5 py-0.2 rounded-full text-[10px] ${isAllActive ? 'bg-white/20 text-white' : 'bg-white text-slate-700 border border-slate-200'}">${totalInscriptosSemana}</span>
        </button>
    `;

    servicios.forEach(s => {
        const sId = String(s.id);
        const isActive = (filtroClaseGrilla === sId);
        const sNombre = s.nombre_servicio || s.nombre || 'Servicio';
        const cConf = getServiceColorConfig(s.id);

        const countInscriptosServ = turnos.filter(t => {
            return (t.id_servicio && String(t.id_servicio) === sId) ||
                   (t.servicio && t.servicio.toLowerCase().trim() === sNombre.toLowerCase().trim());
        }).length;

        const isCustom = Boolean(cConf.customHex);
        const pillClass = isActive 
            ? (isCustom ? 'text-white shadow-sm font-black' : `${cConf.activePill} font-black`)
            : `bg-slate-50 hover:bg-white text-slate-700 border border-slate-200 hover:border-slate-300 font-bold`;

        const pillStyle = (isActive && isCustom) 
            ? `style="background-color: ${cConf.customHex};"` 
            : '';
        const dotStyle = isCustom ? `style="background-color: ${cConf.customHex};"` : '';
        const dotClass = isCustom ? 'w-2.5 h-2.5 rounded-full shrink-0' : `w-2.5 h-2.5 rounded-full ${cConf.dot} shrink-0`;

        html += `
            <button type="button" onclick="filtrarPorPillServicio('${sId}')" ${pillStyle} class="px-3.5 py-1.5 rounded-xl text-xs flex items-center gap-1.5 transition-all shrink-0 cursor-pointer ${pillClass}">
                <span class="${dotClass}" ${dotStyle}></span>
                <span>${escapeHtml(sNombre)}</span>
                <span class="ml-1 px-1.5 py-0.2 rounded-full text-[10px] ${isActive ? 'bg-white/20 text-white' : 'bg-white text-slate-600 border border-slate-200'}">${countInscriptosServ}</span>
            </button>
        `;
    });

    container.innerHTML = html;

    const lblResumen = document.getElementById('labelResumenFiltroServicio');
    if (lblResumen) {
        if (filtroClaseGrilla === 'todos') {
            lblResumen.textContent = `Mostrando ${servicios.length} actividades combinadas`;
        } else {
            const servEncontrado = servicios.find(s => String(s.id) === String(filtroClaseGrilla));
            lblResumen.textContent = `Filtrando por: ${servEncontrado ? (servEncontrado.nombre_servicio || servEncontrado.nombre) : 'Servicio'}`;
        }
    }
}

function filtrarPorPillServicio(servicioId) {
    filtroClaseGrilla = String(servicioId);
    const sel = document.getElementById('selectFiltroClaseGrilla');
    if (sel) sel.value = filtroClaseGrilla;
    renderPillsServiciosGrilla(semanaData.servicios || []);
    renderGrillaSemanal();
}

function onToggleSoloConInscriptosChange() {
    renderGrillaSemanal();
}

function isNegocioOpenOnDay(dateObj, config) {
    if (!config) return true;
    let diasTrabajo = config.dias_trabajo || '';
    if (typeof diasTrabajo === 'string' && diasTrabajo.trim()) {
        try {
            if (diasTrabajo.startsWith('[') || diasTrabajo.startsWith('{')) {
                const parsed = JSON.parse(diasTrabajo);
                if (Array.isArray(parsed)) {
                    diasTrabajo = parsed;
                }
            }
        } catch(e) {}
    }

    const dayNum = dateObj.getDay(); // 0 = dom, 1 = lun, etc.
    const dayNames = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
    const currentName = dayNames[dayNum];

    // Verificar si hay horarios detallados con activo: false
    if (config.horarios_detallados_json) {
        try {
            const hDet = typeof config.horarios_detallados_json === 'string'
                ? JSON.parse(config.horarios_detallados_json)
                : config.horarios_detallados_json;
            const dayKeyMap = { 1: 'lun', 2: 'mar', 3: 'mie', 4: 'jue', 5: 'vie', 6: 'sab', 0: 'dom' };
            const textKey = dayKeyMap[dayNum];
            const diaData = (hDet && (hDet[String(dayNum)] !== undefined ? hDet[String(dayNum)] : (textKey ? hDet[textKey] : null)));
            if (diaData && diaData.activo === false) {
                return false;
            }
        } catch(e) {}
    }

    if (Array.isArray(diasTrabajo) && diasTrabajo.length > 0) {
        const lowerList = diasTrabajo.map(d => String(d).toLowerCase().trim());
        return lowerList.includes(currentName) || lowerList.includes(String(dayNum));
    } else if (typeof diasTrabajo === 'string' && diasTrabajo.trim()) {
        const lowerStr = diasTrabajo.toLowerCase();
        return lowerStr.includes(currentName) || lowerStr.includes(String(dayNum));
    }

    return true;
}

function getServiceSlotsForDayBusiness(servicio, dateObj, config) {
    const duracion = parseInt(servicio.duracion || servicio.duracion_minutos || 60, 10) || 60;
    let step = duracion;
    if (config && config.intervalo_turnos && config.intervalo_turnos !== 'servicio') {
        const parsedInt = parseInt(config.intervalo_turnos, 10);
        if (!isNaN(parsedInt) && parsedInt > 0) step = parsedInt;
    }

    let tramos = [];
    let hasServiceSpecificSchedule = false;
    if (servicio && servicio.horarios_especificos_json) {
        try {
            const hSpec = typeof servicio.horarios_especificos_json === 'string'
                ? JSON.parse(servicio.horarios_especificos_json)
                : servicio.horarios_especificos_json;
            if (hSpec && typeof hSpec === 'object' && Object.keys(hSpec).length > 0) {
                hasServiceSpecificSchedule = true;
                const dayKeyMap = { 1: 'lun', 2: 'mar', 3: 'mie', 4: 'jue', 5: 'vie', 6: 'sab', 0: 'dom' };
                const textKey = dayKeyMap[dateObj.getDay()];
                const diaData = hSpec[String(dateObj.getDay())] !== undefined ? hSpec[String(dateObj.getDay())] : (textKey ? hSpec[textKey] : null);
                if (!diaData || diaData.activo === false || !Array.isArray(diaData.tramos) || diaData.tramos.length === 0) {
                    return [];
                }
                tramos = diaData.tramos.map(t => {
                    let [sh, sm] = (t.inicio || '09:00').split(':').map(Number);
                    let [eh, em] = (t.fin || '18:00').split(':').map(Number);
                    return { start: sh * 60 + sm, end: eh * 60 + em };
                }).filter(t => t.start < t.end);
                if (tramos.length === 0) return [];
            }
        } catch(e) {}
    }

    if (!hasServiceSpecificSchedule && config && config.horarios_detallados_json) {
        try {
            const hDet = typeof config.horarios_detallados_json === 'string'
                ? JSON.parse(config.horarios_detallados_json)
                : config.horarios_detallados_json;
            const dayKeyMap = { 1: 'lun', 2: 'mar', 3: 'mie', 4: 'jue', 5: 'vie', 6: 'sab', 0: 'dom' };
            const textKey = dayKeyMap[dateObj.getDay()];
            const diaData = (hDet && (hDet[String(dateObj.getDay())] !== undefined ? hDet[String(dateObj.getDay())] : (textKey ? hDet[textKey] : null)));
            if (diaData && diaData.activo !== false && Array.isArray(diaData.tramos) && diaData.tramos.length > 0) {
                tramos = diaData.tramos.map(t => {
                    let [sh, sm] = (t.inicio || '09:00').split(':').map(Number);
                    let [eh, em] = (t.fin || '18:00').split(':').map(Number);
                    return { start: sh * 60 + sm, end: eh * 60 + em };
                });
            }
        } catch(e) {}
    }

    if (tramos.length === 0) {
        let [sh, sm] = (config.hora_apertura || '09:00').split(':').map(Number);
        let [eh, em] = (config.hora_cierre || '18:00').split(':').map(Number);
        let openMins = sh * 60 + sm;
        let closeMins = eh * 60 + em;

        if (config.hora_descanso_inicio && config.hora_descanso_fin) {
            let [dh1, dm1] = config.hora_descanso_inicio.split(':').map(Number);
            let [dh2, dm2] = config.hora_descanso_fin.split(':').map(Number);
            let breakStart = dh1 * 60 + dm1;
            let breakEnd = dh2 * 60 + dm2;
            if (breakStart > openMins && breakStart < closeMins) {
                tramos.push({ start: openMins, end: breakStart });
                if (breakEnd < closeMins) tramos.push({ start: breakEnd, end: closeMins });
            } else {
                tramos.push({ start: openMins, end: closeMins });
            }
        } else {
            tramos.push({ start: openMins, end: closeMins });
        }
    }

    const slots = [];
    tramos.forEach(tramo => {
        for (let m = tramo.start; m + duracion <= tramo.end; m += step) {
            let hh = String(Math.floor(m / 60)).padStart(2, '0');
            let mm = String(m % 60).padStart(2, '0');
            slots.push(`${hh}:${mm}`);
        }
    });

    return slots;
}

function renderGrillaSemanal() {
    const container = document.getElementById('grillaSemanaContainer');
    if (!container) return;

    const dias = getRangoSemanaDates(currentWeekOffset);
    const hoyStr = formatLocalDateStr(new Date());
    const servicios = (semanaData && Array.isArray(semanaData.servicios)) ? semanaData.servicios : [];
    const turnos = (semanaData && Array.isArray(semanaData.turnos)) ? semanaData.turnos : [];
    const config = semanaData.config || {};

    const toggleSoloInscriptos = document.getElementById('toggleSoloConInscriptos');
    const soloConInscriptos = toggleSoloInscriptos ? toggleSoloInscriptos.checked : true;

    let totalClasesSemana = 0;
    let totalInscriptosSemana = 0;
    let totalCapacidadSemana = 0;

    // Procesar días y recopilar matriz horaria tipo Excel
    const diasMatrix = [];
    const allHorasSet = new Set();

    dias.forEach(dateObj => {
        const fechaStr = formatLocalDateStr(dateObj);
        const isHoy = fechaStr === hoyStr;

        const dayNameCap = dateObj.toLocaleDateString('es-AR', { weekday: 'long' });
        const dayNameDisplay = dayNameCap.charAt(0).toUpperCase() + dayNameCap.slice(1);
        const dayNum = dateObj.getDate();
        const monthShort = dateObj.toLocaleDateString('es-AR', { month: 'short' });

        const isOpen = isNegocioOpenOnDay(dateObj, config);
        const turnosDelDia = turnos.filter(t => t.fecha === fechaStr);

        // Los días que están cerrados NO deben aparecer en la grilla para no ocupar espacio
        if (!isOpen && turnosDelDia.length === 0) {
            return;
        }

        let clasesDelDia = [];
        let scheduledSlotsKeys = new Set();

        // 1. Identificar todas las clases con alumnos en la base de datos para este día
        turnosDelDia.forEach(t => {
            const tHora = String(t.hora).substring(0, 5);
            const tServId = t.id_servicio || 0;

            if (filtroClaseGrilla !== 'todos' && tServId && String(tServId) !== String(filtroClaseGrilla)) {
                return;
            }

            const key = `${tServId}_${tHora}`;
            if (!scheduledSlotsKeys.has(key)) {
                scheduledSlotsKeys.add(key);

                const sObj = servicios.find(s => parseInt(s.id) === parseInt(tServId)) || {
                    id: tServId,
                    nombre_servicio: t.servicio || 'Clase',
                    cupo_maximo: 10,
                    profesional: t.profesional || 'Instructor'
                };

                const inscriptos = turnosDelDia.filter(other => {
                    const matchServ = (other.id_servicio && parseInt(other.id_servicio) === parseInt(tServId)) ||
                                      (other.servicio && other.servicio.toLowerCase().trim() === String(t.servicio).toLowerCase().trim());
                    const matchHora = String(other.hora).substring(0, 5) === tHora;
                    return matchServ && matchHora;
                });

                clasesDelDia.push({
                    servicioId: sObj.id,
                    servicioNombre: sObj.nombre_servicio || t.servicio || 'Clase',
                    hora: tHora,
                    duracion: parseInt(sObj.duracion || sObj.duracion_minutos || 30, 10) || 30,
                    profesional: t.profesional || sObj.profesional || 'Instructor',
                    cupoMaximo: parseInt(sObj.cupo_maximo || 10, 10) || 10,
                    inscriptos: inscriptos
                });
            }
        });

        // 2. Si el usuario desea ver todos los horarios del día
        if (!soloConInscriptos) {
            if (isOpen) {
                servicios.forEach(s => {
                    if (filtroClaseGrilla !== 'todos' && String(s.id) !== String(filtroClaseGrilla)) {
                        return;
                    }

                    const cupoMax = parseInt(s.cupo_maximo || 10, 10) || 10;
                    const sNombre = s.nombre_servicio || s.nombre || 'Clase';
                    const prof = s.profesional || 'Instructor';

                    const slots = getServiceSlotsForDayBusiness(s, dateObj, config);
                    slots.forEach(horaSlot => {
                        const key = `${s.id}_${horaSlot}`;
                        if (!scheduledSlotsKeys.has(key)) {
                            scheduledSlotsKeys.add(key);

                            const inscriptos = turnosDelDia.filter(t => {
                                const matchServ = (t.id_servicio && parseInt(t.id_servicio) === parseInt(s.id)) ||
                                                  (t.servicio && t.servicio.toLowerCase().trim() === sNombre.toLowerCase().trim());
                                const matchHora = String(t.hora).substring(0, 5) === horaSlot;
                                return matchServ && matchHora;
                            });

                            if (!soloConInscriptos || inscriptos.length > 0) {
                                clasesDelDia.push({
                                    servicioId: s.id,
                                    servicioNombre: sNombre,
                                    hora: horaSlot,
                                    duracion: parseInt(s.duracion || s.duracion_minutos || 30, 10) || 30,
                                    profesional: prof,
                                    cupoMaximo: cupoMax,
                                    inscriptos: inscriptos
                                });
                            }
                        }
                    });
                });
            }
        }

        // Ordenar clases cronológicamente
        clasesDelDia.sort((a, b) => {
            const cmpHora = a.hora.localeCompare(b.hora);
            if (cmpHora !== 0) return cmpHora;
            return a.servicioNombre.localeCompare(b.servicioNombre);
        });

        // Acumular métricas y horarios globales
        clasesDelDia.forEach(c => {
            totalClasesSemana++;
            totalInscriptosSemana += c.inscriptos.length;
            totalCapacidadSemana += c.cupoMaximo;
            allHorasSet.add(c.hora);
        });

        diasMatrix.push({
            fechaStr,
            isHoy,
            dayNameDisplay,
            dayNum,
            monthShort,
            clasesDelDia
        });
    });

    if (diasMatrix.length === 0) {
        container.className = 'w-full max-w-[1680px] mx-auto';
        container.innerHTML = `
            <div class="py-16 text-center text-slate-400 bg-white rounded-3xl border border-dashed border-slate-200">
                <span class="material-symbols-outlined text-4xl text-slate-300 mb-2">event_busy</span>
                <p class="font-bold text-slate-600 text-sm">No hay clases o días habilitados para esta semana.</p>
                <p class="text-xs text-slate-400 mt-1">Podés navegar a otra semana o revisar los horarios en Ajustes.</p>
            </div>
        `;
    } else {
        const allHoras = Array.from(allHorasSet).sort();

        const thDiasHtml = diasMatrix.map(d => {
            const count = d.clasesDelDia.length;
            const badgeText = count > 0 ? `${count} ${count === 1 ? 'clase' : 'clases'}` : 'Sin clases';
            if (d.isHoy) {
                return `
                    <th class="bg-gradient-to-b from-orange-500 to-amber-500 text-white border-b border-r last:border-r-0 border-orange-400 px-3 py-2.5 text-center min-w-[160px]">
                        <div class="flex items-center justify-center gap-1.5">
                            <span class="text-[11px] font-black uppercase tracking-wider">${d.dayNameDisplay}</span>
                            <span class="px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase bg-white text-orange-700 leading-none">Hoy</span>
                        </div>
                        <div class="flex items-center justify-center gap-2 mt-1">
                            <span class="text-sm font-black">${d.dayNum} ${d.monthShort}</span>
                            <span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-white/25 text-white">${badgeText}</span>
                        </div>
                    </th>
                `;
            }
            return `
                <th class="bg-slate-100/90 text-slate-800 border-b border-r last:border-r-0 border-slate-300 px-3 py-2.5 text-center min-w-[160px]">
                    <span class="text-[11px] font-black uppercase tracking-wider text-slate-500 block">${d.dayNameDisplay}</span>
                    <div class="flex items-center justify-center gap-2 mt-1">
                        <span class="text-sm font-black text-slate-900">${d.dayNum} ${d.monthShort}</span>
                        <span class="px-2 py-0.5 rounded-md text-[10px] font-bold ${count > 0 ? 'bg-orange-100 text-orange-800' : 'bg-slate-200/70 text-slate-500'}">${badgeText}</span>
                    </div>
                </th>
            `;
        }).join('');

        let tbodyHtml = '';
        if (allHoras.length === 0) {
            const hasCuposServs = Array.isArray(semanaData?.servicios) && semanaData.servicios.length > 0;
            const msgEmpty = !hasCuposServs
                ? 'Creá un servicio configurado para Cupos/Alumnos en la sección Servicios para ver sus clases aquí.'
                : (soloConInscriptos
                    ? 'No hay alumnos inscriptos esta semana. Desmarcá "Solo clases con inscriptos" para ver toda la grilla horaria.'
                    : 'No hay horarios configurados para los días de esta semana.');
            tbodyHtml = `
                <tr>
                    <td colspan="${diasMatrix.length + 1}" class="py-14 px-4 text-center bg-white">
                        <span class="material-symbols-outlined text-3xl text-slate-300 block mb-1.5">grid_off</span>
                        <p class="text-sm font-bold text-slate-600">Sin clases para mostrar en la grilla</p>
                        <p class="text-xs text-slate-400 mt-1">${msgEmpty}</p>
                    </td>
                </tr>
            `;
        } else {
            // Construir bloques horarios cada 2 horas (ej. 08:00 - 10:00, 10:00 - 12:00, ...)
            let minStartHour = 8;
            let maxEndHour = 22;
            if (config && config.hora_apertura) {
                const openH = parseInt(String(config.hora_apertura).split(':')[0], 10);
                if (!isNaN(openH)) minStartHour = Math.min(minStartHour, Math.floor(openH / 2) * 2);
            }
            if (config && config.hora_cierre) {
                const closeH = parseInt(String(config.hora_cierre).split(':')[0], 10);
                if (!isNaN(closeH)) maxEndHour = Math.max(maxEndHour, Math.ceil(closeH / 2) * 2);
            }
            allHoras.forEach(hStr => {
                const hh = parseInt(hStr.split(':')[0], 10);
                if (!isNaN(hh)) {
                    minStartHour = Math.min(minStartHour, Math.floor(hh / 2) * 2);
                    maxEndHour = Math.max(maxEndHour, Math.floor(hh / 2) * 2 + 2);
                }
            });

            const timeBlocks = [];
            for (let b = minStartHour; b < maxEndHour; b += 2) {
                timeBlocks.push({
                    startHour: b,
                    endHour: b + 2,
                    labelStart: `${String(b).padStart(2, '0')}:00`,
                    labelEnd: `${String(b + 2).padStart(2, '0')}:00`
                });
            }

            tbodyHtml = timeBlocks.map((blk, rowIdx) => {
                const rowBg = rowIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/40';
                const tdsHtml = diasMatrix.map(d => {
                    const cellClasses = d.clasesDelDia.filter(c => {
                        const cHour = parseInt(String(c.hora).split(':')[0], 10);
                        return !isNaN(cHour) && cHour >= blk.startHour && cHour < blk.endHour;
                    });
                    const tdBg = d.isHoy ? 'bg-orange-50/30' : '';

                    if (cellClasses.length === 0) {
                        return `<td class="border-b border-r last:border-r-0 border-slate-200 p-2 align-middle text-center h-[58px] ${tdBg}"><span class="text-slate-300 text-xs select-none">—</span></td>`;
                    }

                    const cardsInCell = cellClasses.map(c => {
                        const ocupados = c.inscriptos.length;
                        const cupoMax = c.cupoMaximo;
                        const libres = Math.max(0, cupoMax - ocupados);
                        const pctOcupacion = cupoMax > 0 ? Math.min(100, Math.round((ocupados / cupoMax) * 100)) : 0;
                        const cConf = getServiceColorConfig(c.servicioId);

                        let badgeOcupacion = '';
                        let barraColor = cConf.progressBar;
                        if (ocupados >= cupoMax) {
                            badgeOcupacion = `<span class="px-1.5 py-0.5 rounded text-[9px] font-black bg-rose-100 text-rose-700 whitespace-nowrap">COMPLETO</span>`;
                            barraColor = 'bg-rose-500';
                        } else if (ocupados > 0 && libres <= 2) {
                            badgeOcupacion = `<span class="px-1.5 py-0.5 rounded text-[9px] font-black bg-amber-100 text-amber-800 whitespace-nowrap">${libres} lib.</span>`;
                            barraColor = 'bg-amber-500';
                        } else if (ocupados > 0) {
                            badgeOcupacion = `<span class="px-1.5 py-0.5 rounded text-[9px] font-black bg-emerald-100 text-emerald-800 whitespace-nowrap">${libres} lib.</span>`;
                            barraColor = 'bg-emerald-500';
                        } else {
                            badgeOcupacion = `<span class="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-100 text-slate-600 whitespace-nowrap">${cupoMax} cupos</span>`;
                            barraColor = 'bg-slate-300';
                        }

                        const jsonCardData = JSON.stringify({
                            servicioId: c.servicioId,
                            servicioNombre: c.servicioNombre,
                            fecha: d.fechaStr,
                            hora: c.hora,
                            profesional: c.profesional,
                            cupoMaximo: c.cupoMaximo,
                            duracion: parseInt(c.duracion || 30, 10) || 30
                        }).replace(/"/g, '&quot;');

                        const [ch, cm] = String(c.hora || '09:00').split(':').map(Number);
                        const durMin = parseInt(c.duracion || 30, 10) || 30;
                        const durLabel = durMin >= 60 ? (durMin % 60 === 0 ? (durMin === 60 ? '1 hora' : `${durMin / 60} horas`) : `${Math.floor(durMin / 60)} h ${durMin % 60} min`) : `${durMin} min`;
                        const endTot = ((isNaN(ch) ? 9 : ch) * 60) + (isNaN(cm) ? 0 : cm) + durMin;
                        const horaFin = `${String(Math.floor(endTot / 60) % 24).padStart(2, '0')}:${String(endTot % 60).padStart(2, '0')}`;

                        const isCustom = Boolean(cConf.customHex);
                        const svcHex = isCustom ? cConf.customHex : '#f97316';
                        const cardStyle = `style="background-color: ${svcHex}12; border-color: ${svcHex}45; border-left: 4px solid ${svcHex};"`;
                        const timePillStyle = `style="background-color: ${svcHex}1F; color: ${svcHex}; border-color: ${svcHex}40;"`;
                        const dotStyle = `style="background-color: ${svcHex};"`;
                        const barStyle = isCustom ? `style="width: ${pctOcupacion}%; background-color: ${svcHex};"` : `style="width: ${pctOcupacion}%;"`;
                        const barClass = isCustom ? 'h-full rounded-full' : `${barraColor} h-full rounded-full`;

                        return `
                            <div onclick="abrirModalDetalleClaseFromCard('${jsonCardData}')" ${cardStyle} class="border rounded-lg p-2 shadow-2xs hover:shadow-sm transition-all cursor-pointer group">
                                <div class="flex flex-wrap items-center justify-between gap-1 mb-1">
                                    <span ${timePillStyle} class="inline-flex items-center gap-0.5 text-[10px] font-black px-1.5 py-0.5 rounded border whitespace-nowrap">
                                        <span class="material-symbols-outlined text-[11px]">schedule</span> ${c.hora} - ${horaFin} · ${durLabel}
                                    </span>
                                    ${badgeOcupacion}
                                </div>
                                <h4 class="text-xs font-extrabold text-slate-900 leading-tight truncate flex items-center gap-1.5">
                                    <span ${dotStyle} class="w-2 h-2 rounded-full shrink-0"></span>
                                    <span class="truncate">${escapeHtml(c.servicioNombre)}</span>
                                </h4>
                                <div class="flex items-center justify-between gap-1.5 mt-1 text-[10px]">
                                    <span class="text-slate-600 font-medium truncate flex items-center gap-0.5">
                                        <span class="material-symbols-outlined text-[11px] text-slate-400">person</span>
                                        ${escapeHtml(c.profesional)}
                                    </span>
                                    <span class="font-extrabold text-slate-800 shrink-0">${ocupados}/${cupoMax}</span>
                                </div>
                                <div class="w-full bg-white/80 h-1 rounded-full overflow-hidden mt-1.5">
                                    <div class="${barClass}" ${barStyle}></div>
                                </div>
                            </div>
                        `;
                    }).join('');

                    return `<td class="border-b border-r last:border-r-0 border-slate-200 p-1.5 align-top space-y-1.5 ${tdBg}">${cardsInCell}</td>`;
                }).join('');

                return `
                    <tr class="${rowBg} hover:bg-slate-50/80 transition-colors">
                        <td class="sticky left-0 z-10 bg-slate-100/95 backdrop-blur-xs border-b border-r border-slate-300 px-2.5 py-3 text-center align-middle whitespace-nowrap">
                            <span class="block text-xs font-black text-slate-800">${blk.labelStart}</span>
                            <span class="block text-[10px] font-bold text-slate-400">a ${blk.labelEnd}</span>
                        </td>
                        ${tdsHtml}
                    </tr>
                `;
            }).join('');
        }

        // Vista Móvil (< md): Tarjetas limpias por día sin scroll horizontal para celulares
        const mobileDaysWithClasses = diasMatrix.filter(d => d.clasesDelDia.length > 0);
        let mobileHtml = '';
        if (mobileDaysWithClasses.length === 0) {
            const hasCuposServs = Array.isArray(semanaData?.servicios) && semanaData.servicios.length > 0;
            const msgEmpty = !hasCuposServs
                ? 'Creá un servicio configurado para Cupos/Alumnos en la sección Servicios para ver sus clases aquí.'
                : (soloConInscriptos
                    ? 'No hay alumnos inscriptos esta semana. Desmarcá "Solo clases con inscriptos" para ver toda la grilla horaria.'
                    : 'No hay horarios configurados para los días de esta semana.');
            mobileHtml = `
                <div class="md:hidden py-12 px-4 text-center bg-white rounded-2xl border border-slate-200 shadow-xs">
                    <span class="material-symbols-outlined text-3xl text-slate-300 block mb-1.5">grid_off</span>
                    <p class="text-sm font-bold text-slate-600">Sin clases para mostrar en la grilla</p>
                    <p class="text-xs text-slate-400 mt-1">${msgEmpty}</p>
                </div>
            `;
        } else {
            mobileHtml = `<div class="md:hidden space-y-3">` + mobileDaysWithClasses.map(d => {
                const count = d.clasesDelDia.length;
                const badgeText = `${count} ${count === 1 ? 'clase' : 'clases'}`;
                const dayHeader = d.isHoy
                    ? `<div class="bg-gradient-to-r from-orange-500 to-amber-500 text-white px-4 py-2.5 flex items-center justify-between gap-2">
                           <div class="flex items-center gap-2">
                               <span class="text-xs font-black uppercase tracking-wider">${d.dayNameDisplay} ${d.dayNum} ${d.monthShort}</span>
                               <span class="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-white text-orange-700">Hoy</span>
                           </div>
                           <span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-white/25 text-white">${badgeText}</span>
                       </div>`
                    : `<div class="bg-slate-100/90 border-b border-slate-200 px-4 py-2.5 flex items-center justify-between gap-2">
                           <span class="text-xs font-black uppercase tracking-wider text-slate-800">${d.dayNameDisplay} <span class="text-slate-500 font-bold">${d.dayNum} ${d.monthShort}</span></span>
                           <span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-orange-100 text-orange-800">${badgeText}</span>
                       </div>`;

                const mobileCards = d.clasesDelDia.map(c => {
                    const ocupados = c.inscriptos.length;
                    const cupoMax = c.cupoMaximo;
                    const libres = Math.max(0, cupoMax - ocupados);
                    const pctOcupacion = cupoMax > 0 ? Math.min(100, Math.round((ocupados / cupoMax) * 100)) : 0;
                    const cConf = getServiceColorConfig(c.servicioId);
                    const isCustom = Boolean(cConf.customHex);
                    const svcHex = isCustom ? cConf.customHex : '#f97316';

                    const [ch, cm] = String(c.hora || '09:00').split(':').map(Number);
                    const durMin = parseInt(c.duracion || 30, 10) || 30;
                    const durLabelM = durMin >= 60 ? (durMin % 60 === 0 ? (durMin === 60 ? '1 hora' : `${durMin / 60} horas`) : `${Math.floor(durMin / 60)} h ${durMin % 60} min`) : `${durMin} min`;
                    const endTot = ((isNaN(ch) ? 9 : ch) * 60) + (isNaN(cm) ? 0 : cm) + durMin;
                    const horaFin = `${String(Math.floor(endTot / 60) % 24).padStart(2, '0')}:${String(endTot % 60).padStart(2, '0')}`;

                    let badgeOcupacion = '';
                    let barraColor = cConf.progressBar;
                    if (ocupados >= cupoMax) {
                        badgeOcupacion = `<span class="px-2 py-0.5 rounded-md text-[10px] font-black bg-rose-100 text-rose-700 whitespace-nowrap">COMPLETO</span>`;
                        barraColor = 'bg-rose-500';
                    } else if (ocupados > 0 && libres <= 2) {
                        badgeOcupacion = `<span class="px-2 py-0.5 rounded-md text-[10px] font-black bg-amber-100 text-amber-800 whitespace-nowrap">Últimos ${libres}</span>`;
                        barraColor = 'bg-amber-500';
                    } else if (ocupados > 0) {
                        badgeOcupacion = `<span class="px-2 py-0.5 rounded-md text-[10px] font-black bg-emerald-100 text-emerald-800 whitespace-nowrap">${libres} libres</span>`;
                        barraColor = 'bg-emerald-500';
                    } else {
                        badgeOcupacion = `<span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-600 whitespace-nowrap">Disponible (${cupoMax})</span>`;
                        barraColor = 'bg-slate-300';
                    }

                    const jsonCardData = JSON.stringify({
                        servicioId: c.servicioId,
                        servicioNombre: c.servicioNombre,
                        fecha: d.fechaStr,
                        hora: c.hora,
                        profesional: c.profesional,
                        cupoMaximo: c.cupoMaximo,
                        duracion: durMin
                    }).replace(/"/g, '&quot;');

                    const barStyle = isCustom ? `style="width: ${pctOcupacion}%; background-color: ${svcHex};"` : `style="width: ${pctOcupacion}%;"`;
                    const barClass = isCustom ? 'h-full rounded-full' : `${barraColor} h-full rounded-full`;

                    return `
                        <div onclick="abrirModalDetalleClaseFromCard('${jsonCardData}')" style="background-color: ${svcHex}12; border-color: ${svcHex}45; border-left: 4px solid ${svcHex};" class="border rounded-xl p-3 active:scale-[0.99] transition-all cursor-pointer">
                            <div class="flex items-center justify-between gap-2 mb-1.5">
                                <span style="background-color: ${svcHex}1F; color: ${svcHex}; border-color: ${svcHex}40;" class="inline-flex items-center gap-1 text-xs font-black px-2 py-0.5 rounded-md border">
                                    <span class="material-symbols-outlined text-[13px]">schedule</span> ${c.hora} - ${horaFin} · ${durLabelM}
                                </span>
                                ${badgeOcupacion}
                            </div>
                            <div class="flex items-center justify-between gap-2">
                                <div class="min-w-0">
                                    <h4 class="text-sm font-extrabold text-slate-900 truncate flex items-center gap-1.5">
                                        <span style="background-color: ${svcHex};" class="w-2.5 h-2.5 rounded-full shrink-0"></span>
                                        <span class="truncate">${escapeHtml(c.servicioNombre)}</span>
                                    </h4>
                                    <p class="text-[11px] font-semibold text-slate-600 mt-0.5 flex items-center gap-1">
                                        <span class="material-symbols-outlined text-[13px] text-slate-400">person</span>
                                        <span class="truncate">${escapeHtml(c.profesional)}</span>
                                    </p>
                                </div>
                                <span class="text-xs font-black text-slate-800 shrink-0">${ocupados}/${cupoMax}</span>
                            </div>
                            <div class="w-full bg-white/80 h-1.5 rounded-full overflow-hidden mt-2">
                                <div class="${barClass}" ${barStyle}></div>
                            </div>
                        </div>
                    `;
                }).join('');

                return `
                    <div class="bg-white rounded-2xl border ${d.isHoy ? 'border-orange-300 shadow-sm' : 'border-slate-200 shadow-xs'} overflow-hidden">
                        ${dayHeader}
                        <div class="p-3 space-y-2.5">
                            ${mobileCards}
                        </div>
                    </div>
                `;
            }).join('') + `</div>`;
        }

        container.className = 'w-full max-w-[1680px] mx-auto';
        container.innerHTML = `
            ${mobileHtml}
            <div class="hidden md:block bg-white rounded-2xl border border-slate-300 shadow-sm overflow-x-auto custom-scrollbar">
                <table class="w-full border-collapse min-w-[780px] text-left">
                    <thead>
                        <tr>
                            <th class="sticky left-0 z-20 w-24 sm:w-28 bg-slate-200/90 border-b border-r border-slate-300 px-3 py-3 text-[11px] font-black uppercase tracking-wider text-slate-700 text-center">
                                Horario
                            </th>
                            ${thDiasHtml}
                        </tr>
                    </thead>
                    <tbody>
                        ${tbodyHtml}
                    </tbody>
                </table>
            </div>
        `;
    }

    // Actualizar métricas superiores de la semana
    const statClases = document.getElementById('statSemanaTotalClases');
    const statAlumnos = document.getElementById('statSemanaTotalAlumnos');
    const statLibres = document.getElementById('statSemanaCuposLibres');
    const statPct = document.getElementById('statSemanaOcupacionPct');
    const badgeTab = document.getElementById('badgeSemanaInscriptosCount');

    if (statClases) statClases.textContent = totalClasesSemana;
    if (statAlumnos) statAlumnos.textContent = totalInscriptosSemana;
    if (statLibres) statLibres.textContent = Math.max(0, totalCapacidadSemana - totalInscriptosSemana);
    
    const pct = totalCapacidadSemana > 0 ? Math.round((totalInscriptosSemana / totalCapacidadSemana) * 100) : 0;
    if (statPct) statPct.textContent = `${pct}%`;
    if (badgeTab) {
        badgeTab.textContent = totalClasesSemana;
        badgeTab.classList.remove('hidden');
    }
}

function abrirModalDetalleClaseFromCard(jsonStr) {
    try {
        const data = JSON.parse(jsonStr);
        abrirModalDetalleClase(data);
    } catch(e) {
        console.error('Error al abrir modal detalle clase:', e);
    }
}

function abrirModalDetalleClase(data) {
    claseActivaModal = data;

    const modal = document.getElementById('modalDetalleClaseAsistencia');
    if (!modal) return;

    // Título y encabezado
    document.getElementById('modalDetalleClaseServicioNombre').textContent = data.servicioNombre;
    document.getElementById('modalDetalleClaseTitulo').textContent = data.servicioNombre;
    const svcMatch = Array.isArray(semanaData?.servicios) ? semanaData.servicios.find(s => String(s.id) === String(data.servicioId)) : null;
    const durM = parseInt(data.duracion || svcMatch?.duracion || svcMatch?.duracion_minutos || 30, 10) || 30;
    const durMText = durM >= 60 ? (durM % 60 === 0 ? (durM === 60 ? '1 hora' : `${durM / 60} horas`) : `${Math.floor(durM / 60)} h ${durM % 60} min`) : `${durM} min`;
    const [mh, mm] = String(data.hora || '09:00').split(':').map(Number);
    const mEnd = ((isNaN(mh) ? 9 : mh) * 60) + (isNaN(mm) ? 0 : mm) + durM;
    const mHoraFin = `${String(Math.floor(mEnd / 60) % 24).padStart(2, '0')}:${String(mEnd % 60).padStart(2, '0')}`;
    document.getElementById('modalDetalleClaseHora').textContent = `${data.hora} - ${mHoraFin} (${durMText})`;
    document.getElementById('modalDetalleClaseProf').textContent = data.profesional || 'Instructor';

    // Formatear fecha bonita
    const [y, m, d] = data.fecha.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    const fBonita = dateObj.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
    document.getElementById('modalDetalleClaseFecha').textContent = fBonita.charAt(0).toUpperCase() + fBonita.slice(1);

    renderAlumnosInscriptosModal();
    poblarSelectAlumnosParaInscribir();

    modal.classList.remove('hidden');
}

function closeModalDetalleClaseAsistencia() {
    const modal = document.getElementById('modalDetalleClaseAsistencia');
    if (modal) modal.classList.add('hidden');
    claseActivaModal = null;
}

function renderAlumnosInscriptosModal() {
    if (!claseActivaModal) return;

    const turnos = semanaData.turnos || [];
    const inscriptos = turnos.filter(t => {
        const matchFecha = t.fecha === claseActivaModal.fecha;
        const matchHora = String(t.hora).substring(0, 5) === claseActivaModal.hora;
        const matchServ = (t.id_servicio && parseInt(t.id_servicio) === parseInt(claseActivaModal.servicioId)) ||
                          (t.servicio && t.servicio.toLowerCase().trim() === claseActivaModal.servicioNombre.toLowerCase().trim());
        return matchFecha && matchHora && matchServ;
    });

    const ocupados = inscriptos.length;
    const cupoMax = claseActivaModal.cupoMaximo;
    const libres = Math.max(0, cupoMax - ocupados);

    // Actualizar badges de cupo
    const cupoBadge = document.getElementById('modalDetalleClaseCupoBadge');
    if (cupoBadge) {
        if (ocupados >= cupoMax) {
            cupoBadge.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-200';
            cupoBadge.textContent = `COMPLETO (${ocupados}/${cupoMax})`;
        } else {
            cupoBadge.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-200';
            cupoBadge.textContent = `${ocupados} de ${cupoMax} cupos ocupados (${libres} libres)`;
        }
    }

    const countBadge = document.getElementById('modalDetalleClaseInscriptosCountBadge');
    if (countBadge) countBadge.textContent = ocupados;

    const restText = document.getElementById('modalDetalleClaseCuposRestantesText');
    if (restText) restText.textContent = `Cupos disponibles: ${libres}`;

    const listContainer = document.getElementById('modalDetalleClaseInscriptosList');
    if (!listContainer) return;

    if (inscriptos.length === 0) {
        listContainer.innerHTML = `
            <div class="py-8 text-center text-slate-400 bg-slate-50 border border-dashed border-slate-200 rounded-2xl">
                <span class="material-symbols-outlined text-3xl mb-1 text-slate-300">person_off</span>
                <p class="text-xs font-bold text-slate-600">Aún no hay alumnos inscriptos en este horario</p>
                <p class="text-[11px] text-slate-400">Podés sumar alumnos utilizando el recuadro inferior.</p>
            </div>
        `;
        return;
    }

    listContainer.innerHTML = inscriptos.map(al => {
        const isPresente = al.asistio == 1;
        const tel = al.cliente_telefono || al.cliente_celular || '';
        const email = al.cliente_email || '';
        const contacto = tel || email || 'Sin contacto';

        // Enlace WhatsApp
        let wppBtn = '';
        if (tel && tel.replace(/\D/g, '').length >= 7) {
            const cleanPhone = tel.replace(/\D/g, '');
            const wppMsg = encodeURIComponent(`¡Hola ${al.cliente_nombre}! Te recordamos tu clase de ${claseActivaModal.servicioNombre} para el día ${claseActivaModal.fecha} a las ${claseActivaModal.hora} hs en ${negocioNombreUnico || 'nuestro centro'}.`);
            wppBtn = `
                <a href="https://wa.me/${cleanPhone}?text=${wppMsg}" target="_blank" class="w-8 h-8 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-600 flex items-center justify-center transition-colors shadow-2xs" title="Escribir por WhatsApp">
                    <span class="material-symbols-outlined text-[16px]">chat</span>
                </a>
            `;
        }

        // Botón Asistencia Toggle
        const asistBtnClass = isPresente 
            ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs' 
            : 'bg-slate-100 hover:bg-slate-200 text-slate-600';
        const asistIcon = isPresente ? 'check_circle' : 'radio_button_unchecked';
        const asistLabel = isPresente ? 'Presente' : 'Marcar Presente';
        const nextState = isPresente ? 0 : 1;

        const safeStudentName = String(al.cliente_nombre).replace(/'/g, "\\'");

        return `
            <div class="bg-white border border-slate-200 rounded-2xl p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs hover:border-slate-300 transition-all">
                <div class="flex items-center gap-3">
                    <div class="w-10 h-10 rounded-xl ${isPresente ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'} flex items-center justify-center font-bold text-sm shrink-0">
                        ${escapeHtml((al.cliente_nombre || 'A').charAt(0).toUpperCase())}
                    </div>
                    <div>
                        <h5 class="text-xs sm:text-sm font-extrabold text-slate-900">${escapeHtml(al.cliente_nombre)}</h5>
                        <p class="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                            <span class="material-symbols-outlined text-[14px] text-slate-400">call</span>
                            <span>${escapeHtml(contacto)}</span>
                        </p>
                    </div>
                </div>

                <div class="flex items-center justify-end gap-2 shrink-0">
                    ${wppBtn}

                    <!-- Botón Asistencia -->
                    <button type="button" onclick="marcarAsistenciaModal(${al.id_turno}, ${nextState}, this)" class="px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1 transition-all cursor-pointer ${asistBtnClass}">
                        <span class="material-symbols-outlined text-[16px]">${asistIcon}</span>
                        <span>${asistLabel}</span>
                    </button>

                    <!-- Botón Quitar Alumno -->
                    <button type="button" onclick="confirmarRemoverAlumnoClase(${al.id_turno}, '${safeStudentName}')" class="w-8 h-8 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center justify-center transition-colors cursor-pointer" title="Quitar de esta clase">
                        <span class="material-symbols-outlined text-[16px]">close</span>
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

function poblarSelectAlumnosParaInscribir() {
    const sel = document.getElementById('modalDetalleSelectAlumno');
    if (!sel) return;

    sel.innerHTML = '<option value="">-- Seleccionar Alumno del Padrón --</option>';

    if (!allClientes || allClientes.length === 0) return;

    // Ordenar alfabéticamente por nombre
    const ordenados = [...allClientes].sort((a, b) => (a.nombre_completo || '').localeCompare(b.nombre_completo || ''));

    ordenados.forEach(c => {
        const opt = document.createElement('option');
        opt.value = c.id;
        const pDisp = c.pases_disponibles !== undefined ? c.pases_disponibles : 0;
        opt.textContent = `${c.nombre_completo} (${pDisp} clases disponibles)`;
        sel.appendChild(opt);
    });
}

function marcarAsistenciaModal(turnoId, nuevoEstado, btnElem) {
    if (!turnoId) return;

    if (btnElem) {
        btnElem.disabled = true;
        btnElem.classList.add('opacity-50');
    }

    fetch('backend/marcar_asistencia.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_turno: turnoId, asistio: nuevoEstado })
    })
    .then(res => res.json())
    .then(data => {
        if (data.success) {
            // Actualizar localmente en semanaData.turnos
            if (semanaData && Array.isArray(semanaData.turnos)) {
                const target = semanaData.turnos.find(t => parseInt(t.id_turno) === parseInt(turnoId));
                if (target) target.asistio = nuevoEstado;
            }

            renderAlumnosInscriptosModal();
            renderGrillaSemanal();
            if (typeof showToast === 'function') {
                showToast(nuevoEstado === 1 ? '✓ Asistencia marcada correctamente' : 'Asistencia removida', 'success');
            }
        } else {
            if (typeof showToast === 'function') showToast(data.error || 'No se pudo actualizar la asistencia', 'error');
            if (btnElem) {
                btnElem.disabled = false;
                btnElem.classList.remove('opacity-50');
            }
        }
    })
    .catch(err => {
        console.error('Error de red al marcar asistencia:', err);
        if (btnElem) {
            btnElem.disabled = false;
            btnElem.classList.remove('opacity-50');
        }
    });
}

function confirmarRemoverAlumnoClase(turnoId, nombreAlumno) {
    document.getElementById('removerAlumnoTurnoId').value = turnoId;
    document.getElementById('removerAlumnoNombreText').textContent = nombreAlumno || 'este alumno';
    document.getElementById('chkReintegrarPaseRemover').checked = true;

    const modal = document.getElementById('modalConfirmRemoverAlumnoClase');
    if (modal) modal.classList.remove('hidden');
}

function closeModalConfirmRemoverAlumnoClase() {
    const modal = document.getElementById('modalConfirmRemoverAlumnoClase');
    if (modal) modal.classList.add('hidden');
}

function ejecutarRemoverAlumnoClase() {
    const turnoId = document.getElementById('removerAlumnoTurnoId').value;
    const devolverPase = document.getElementById('chkReintegrarPaseRemover').checked ? 1 : 0;
    const btn = document.getElementById('btnConfirmRemoverAlumnoClase');

    if (!turnoId) return;

    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span class="material-symbols-outlined text-[16px] animate-spin">refresh</span> Desinscribiendo...';
    }

    fetch('backend/gestionar_clientes.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            action: 'remover_alumno_clase',
            id_turno: turnoId,
            devolver_pase: devolverPase
        })
    })
    .then(res => res.json())
    .then(data => {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<span class="material-symbols-outlined text-[18px]">check</span><span>Sí, Desinscribir</span>';
        }

        if (data.success) {
            closeModalConfirmRemoverAlumnoClase();

            // Quitar turno localmente
            if (semanaData && Array.isArray(semanaData.turnos)) {
                semanaData.turnos = semanaData.turnos.filter(t => parseInt(t.id_turno) !== parseInt(turnoId));
            }

            renderAlumnosInscriptosModal();
            renderGrillaSemanal();
            cargarClientes(); // Refrescar padrón de alumnos para ver pases actualizados

            if (typeof showToast === 'function') showToast(data.message || 'Alumno desinscripto correctamente', 'success');
        } else {
            if (typeof showToast === 'function') showToast(data.error || 'No se pudo desinscribir al alumno', 'error');
        }
    })
    .catch(err => {
        console.error('Error al remover alumno de clase:', err);
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<span class="material-symbols-outlined text-[18px]">check</span><span>Sí, Desinscribir</span>';
        }
    });
}

function ejecutarInscripcionManualClase() {
    if (!claseActivaModal) return;

    const sel = document.getElementById('modalDetalleSelectAlumno');
    const idCliente = sel ? sel.value : '';
    const btn = document.getElementById('btnInscribirManual');

    if (!idCliente) {
        if (typeof showToast === 'function') showToast('Selecciona a un alumno del padrón para inscribirlo.', 'error');
        if (sel) sel.focus();
        return;
    }

    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span class="material-symbols-outlined text-[16px] animate-spin">refresh</span> Inscribiendo...';
    }

    fetch('backend/gestionar_clientes.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            action: 'inscribir_alumno_clase',
            id_cliente: idCliente,
            id_servicio: claseActivaModal.servicioId,
            servicio: claseActivaModal.servicioNombre,
            fecha: claseActivaModal.fecha,
            hora: claseActivaModal.hora,
            profesional: claseActivaModal.profesional
        })
    })
    .then(res => res.json())
    .then(data => {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<span class="material-symbols-outlined text-[18px]">check_circle</span><span>Inscribir</span>';
        }

        if (data.success) {
            if (sel) sel.value = '';
            if (typeof showToast === 'function') showToast(data.message || 'Alumno inscripto con éxito', 'success');

            // Recargar datos actualizados de la semana y padrón
            cargarClasesSemana();
            cargarClientes();

            // Simular actualización inmediata en modal
            setTimeout(() => {
                if (claseActivaModal) renderAlumnosInscriptosModal();
            }, 300);
        } else {
            if (typeof showToast === 'function') showToast(data.error || 'No se pudo inscribir al alumno', 'error');
        }
    })
    .catch(err => {
        console.error('Error al inscribir alumno a clase:', err);
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<span class="material-symbols-outlined text-[18px]">check_circle</span><span>Inscribir</span>';
        }
    });
}
