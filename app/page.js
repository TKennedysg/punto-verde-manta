"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabase";

const MANTA = [-0.9677, -80.7089];
const COLORES = { rojo: "#dc2626", amarillo: "#eab308", verde: "#16a34a" };
const ESTADO_TXT = { rojo: "Sin atender", amarillo: "Adoptado", verde: "Limpio" };
const KG = { baja: 5, media: 20, alta: 50 }; // estimación por gravedad
const FILTROS = [
  { id: "todos", txt: "Todos" },
  { id: "rojo", txt: "🔴 Sin atender" },
  { id: "amarillo", txt: "🟡 Adoptados" },
  { id: "verde", txt: "🟢 Limpios" },
];
const TIPOS = [
  { id: "plastico", ico: "🧴", txt: "Plástico" },
  { id: "organico", ico: "🍌", txt: "Orgánico" },
  { id: "escombros", ico: "🧱", txt: "Escombros" },
  { id: "electronico", ico: "📺", txt: "Electrónicos" },
  { id: "mixto", ico: "🗑️", txt: "Mixto" },
];
const TIPO_ICO = Object.fromEntries(TIPOS.map((t) => [t.id, t.ico]));
const GRAVEDADES = [
  { id: "baja", ico: "🛍️", txt: "Unas fundas" },
  { id: "media", ico: "🗑️", txt: "Montón visible" },
  { id: "alta", ico: "⚠️", txt: "Botadero" },
];
const PESO_GRAV = { baja: 1, media: 2, alta: 3 };

function distanciaM(a, b) {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * r, dLng = (b[1] - a[1]) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
function diasDesde(f) { return Math.floor((Date.now() - new Date(f).getTime()) / 86400000); }
function urgencia(p, nConf) {
  return (PESO_GRAV[p.gravedad] || 2) * 10 + nConf * 5 + Math.min(diasDesde(p.created_at), 30);
}

const BARRIOS = [
  "Tarqui", "Los Esteros", "Manta Centro", "Barbasquillo", "Murciélago",
  "Jocay", "Altagracia", "San Mateo", "Santa Marianita", "Eloy Alfaro", "Otro",
];

function hace(fecha) {
  const s = Math.floor((Date.now() - new Date(fecha).getTime()) / 1000);
  if (s < 60) return "hace un momento";
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  return `hace ${Math.floor(s / 86400)} d`;
}

async function subirFoto(file, userId, prefijo) {
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
  const path = `${userId}/${prefijo}-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from("fotos").upload(path, file, {
    cacheControl: "3600",
    upsert: false,
  });
  if (error) throw error;
  return supabase.storage.from("fotos").getPublicUrl(path).data.publicUrl;
}

export default function Home() {
  const [session, setSession] = useState(null);
  const [puntos, setPuntos] = useState([]);
  const [confs, setConfs] = useState([]);
  const [mingas, setMingas] = useState([]);
  const [asist, setAsist] = useState([]);
  const [selId, setSelId] = useState(null);
  const [modo, setModo] = useState("ver"); // ver | reportar | login
  const [nuevaUbic, setNuevaUbic] = useState(null);
  const [msg, setMsg] = useState(null);
  const [filtro, setFiltro] = useState("todos");
  const [toasts, setToasts] = useState([]);
  const [fiesta, setFiesta] = useState(false);
  const [verComo, setVerComo] = useState(false);
  const [orden, setOrden] = useState("recientes");

  const mapDiv = useRef(null);
  const mapRef = useRef(null);
  const capaRef = useRef(null);
  const tempRef = useRef(null);
  const LRef = useRef(null);
  const modoRef = useRef(modo);
  modoRef.current = modo;

  const user = session?.user ?? null;

  // ---------- Auth ----------
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  // ---------- Datos + Realtime ----------
  const cargar = useCallback(async () => {
    const [{ data: p }, { data: c }, { data: m }, { data: a }] = await Promise.all([
      supabase.from("puntos").select("*").order("created_at", { ascending: false }),
      supabase.from("confirmaciones").select("punto_id,user_id"),
      supabase.from("mingas").select("*").order("fecha", { ascending: true }),
      supabase.from("minga_asistentes").select("minga_id,user_id"),
    ]);
    if (p) setPuntos(p);
    if (c) setConfs(c);
    if (m) setMingas(m);
    if (a) setAsist(a);
  }, []);

  useEffect(() => {
    cargar();
    const canal = supabase
      .channel("punto-verde-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "puntos" }, (pl) => {
        cargar();
        const n = pl.new || {};
        const lugar = n.barrio || n.ciudad || "Manta";
        let txt = null;
        if (pl.eventType === "INSERT") txt = `🔴 Nuevo punto reportado en ${lugar}`;
        else if (pl.eventType === "UPDATE" && n.estado === "amarillo" && pl.old?.estado !== "amarillo") txt = `🤝 Alguien adoptó un punto en ${lugar}`;
        else if (pl.eventType === "UPDATE" && n.estado === "verde") txt = `🌱 ¡Punto limpiado en ${lugar}!`;
        if (txt) {
          const id = Math.random();
          setToasts((t) => [...t, { id, txt }]);
          setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "confirmaciones" }, cargar)
      .on("postgres_changes", { event: "*", schema: "public", table: "mingas" }, (pl) => {
        cargar();
        if (pl.eventType === "INSERT") {
          const id = Math.random();
          setToasts((t) => [...t, { id, txt: "🧹 ¡Nueva minga convocada! Revisa las próximas mingas" }]);
          setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "minga_asistentes" }, cargar)
      .subscribe();
    return () => { supabase.removeChannel(canal); };
  }, [cargar]);

  // ---------- Mapa ----------
  useEffect(() => {
    let cancel = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancel || mapRef.current || !mapDiv.current) return;
      LRef.current = L;
      const map = L.map(mapDiv.current).setView(MANTA, 14);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap",
      }).addTo(map);
      capaRef.current = L.layerGroup().addTo(map);
      map.on("click", (e) => {
        if (modoRef.current === "reportar") setNuevaUbic([e.latlng.lat, e.latlng.lng]);
      });
      mapRef.current = map;
      setTimeout(() => map.invalidateSize(), 200);
    })();
    return () => { cancel = true; };
  }, []);

  const sel = puntos.find((p) => p.id === selId) || null;

  // Enlace directo: ?p=<id>
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("p");
    if (id && puntos.some((p) => p.id === id) && !selId) setSelId(id);
  }, [puntos]); // eslint-disable-line react-hooks/exhaustive-deps

  const visibles = filtro === "todos" ? puntos : puntos.filter((p) => p.estado === filtro);

  // Marcadores de puntos
  useEffect(() => {
    const L = LRef.current;
    if (!L || !capaRef.current) return;
    capaRef.current.clearLayers();
    visibles.forEach((p) => {
      const m = L.circleMarker([p.lat, p.lng], {
        radius: (p.id === selId ? 4 : 0) + ({ baja: 8, media: 10, alta: 13 }[p.gravedad] || 10),
        color: "white",
        weight: 3,
        fillColor: COLORES[p.estado] || COLORES.rojo,
        fillOpacity: 0.95,
      });
      m.bindTooltip(`${ESTADO_TXT[p.estado]} · ${p.barrio || p.ciudad}`);
      m.on("click", () => { setSelId(p.id); setModo("ver"); });
      m.addTo(capaRef.current);
    });
  }, [visibles, selId, mapRef.current]); // eslint-disable-line react-hooks/exhaustive-deps

  // Marcador temporal del nuevo reporte
  useEffect(() => {
    const L = LRef.current;
    if (!L || !mapRef.current) return;
    if (tempRef.current) { tempRef.current.remove(); tempRef.current = null; }
    if (nuevaUbic && modo === "reportar") {
      tempRef.current = L.marker(nuevaUbic).addTo(mapRef.current);
    }
  }, [nuevaUbic, modo]);

  useEffect(() => {
    if (sel && mapRef.current) mapRef.current.panTo([sel.lat, sel.lng]);
  }, [selId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Estadísticas ----------
  const stats = useMemo(() => ({
    total: puntos.length,
    adoptados: puntos.filter((p) => p.estado === "amarillo").length,
    limpios: puntos.filter((p) => p.estado === "verde").length,
    kg: puntos.filter((p) => p.estado === "verde").reduce((a, p) => a + (KG[p.gravedad] || 20), 0),
    pct: puntos.length ? Math.round((puntos.filter((p) => p.estado === "verde").length / puntos.length) * 100) : 0,
  }), [puntos]);

  const ranking = useMemo(() => {
    const r = {};
    puntos.filter((p) => p.estado === "verde").forEach((p) => {
      const b = p.barrio || "Sin barrio";
      r[b] = (r[b] || 0) + 1;
    });
    return Object.entries(r).sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [puntos]);

  const confsDe = (id) => confs.filter((c) => c.punto_id === id);

  function cercaDeMi() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => mapRef.current?.setView([pos.coords.latitude, pos.coords.longitude], 16),
      () => setMsg({ tipo: "error", txt: "No se pudo obtener tu ubicación." })
    );
  }

  const listaOrdenada = useMemo(() => {
    const arr = [...visibles];
    if (orden === "urgentes") {
      return arr.filter((p) => p.estado !== "verde")
        .sort((a, b) => urgencia(b, confsDe(b.id).length) - urgencia(a, confsDe(a.id).length));
    }
    return arr;
  }, [visibles, orden, confs]); // eslint-disable-line react-hooks/exhaustive-deps

  const mio = useMemo(() => {
    if (!user) return null;
    const rep = puntos.filter((p) => p.reportado_por === user.id).length;
    const ado = puntos.filter((p) => p.adoptado_por === user.id && p.estado === "amarillo").length;
    const lim = puntos.filter((p) => p.adoptado_por === user.id && p.estado === "verde").length;
    const con = confs.filter((c) => c.user_id === user.id).length;
    const insignias = [
      { ok: rep >= 1, ico: "📸", txt: "Primer reporte" },
      { ok: con >= 1, ico: "👀", txt: "Vecino atento" },
      { ok: ado + lim >= 1, ico: "🤝", txt: "Adoptante" },
      { ok: lim >= 1, ico: "🌱", txt: "Héroe verde" },
      { ok: rep + lim >= 5, ico: "🏅", txt: "Guardián de Manta" },
    ];
    return { rep, ado, lim, con, insignias };
  }, [user, puntos, confs]);

  function pedirLogin() {
    setMsg({ tipo: "error", txt: "Inicia sesión o regístrate para continuar." });
    setModo("login");
  }

  function empezarReporte() {
    if (!user) return pedirLogin();
    setSelId(null);
    setNuevaUbic(null);
    setMsg(null);
    setModo("reportar");
  }

  return (
    <main>
      <header className="header">
        <div className="header-top">
          <div>
            <div className="logo">🌿 Punto Verde <span>Manta</span></div>
          </div>
          <div className="user">
            {user ? (
              <>
                <span>{user.is_anonymous ? "🕶️ Anónimo" : user.email}</span>
                <button className="btn link" onClick={() => supabase.auth.signOut()}>Salir</button>
              </>
            ) : (
              <button className="btn sec" onClick={() => { setMsg(null); setModo("login"); }}>Entrar / Registrarme</button>
            )}
          </div>
        </div>

        <section className="hero">
          <div className="hero-txt">
            <span className="hero-badge">♻️ Hecho en Manta, Ecuador · para cualquier ciudad</span>
            <h1>Adopta un punto.<br />Limpia tu ciudad.</h1>
            <p>
              Manta tiene más de 90 puntos críticos de basura. Las apps de reportes sirven para quejarse;
              <b> Punto Verde sirve para limpiarlos</b>: un vecino lo reporta, otro lo adopta, y cuando se limpia
              el mapa se pinta de verde en vivo.
            </p>
            <div className="hero-ctas">
              <button className="btn hero-btn" onClick={empezarReporte}>📸 Reportar un punto</button>
              <button className="btn hero-btn sec" onClick={() => document.getElementById("mapa")?.scrollIntoView({ behavior: "smooth" })}>🗺️ Ver el mapa en vivo</button>
            </div>
          </div>
          <div className="hero-pasos">
            <div className="hero-paso"><span>📸</span><div><b>1. Reporta</b><small>Foto + ubicación en 10 segundos</small></div></div>
            <div className="hero-paso"><span>🤝</span><div><b>2. Adopta</b><small>Un vecino se compromete a limpiarlo</small></div></div>
            <div className="hero-paso"><span>🧹</span><div><b>3. Minga</b><small>Si es grande, lo limpian entre varios</small></div></div>
            <div className="hero-paso"><span>🌱</span><div><b>4. Verde</b><small>Foto del después y el punto se vuelve verde</small></div></div>
          </div>
        </section>

        <div className="stats">
          <div className="stat"><b>{stats.total}</b><small>puntos reportados</small></div>
          <div className="stat"><b>{stats.adoptados}</b><small>adoptados</small></div>
          <div className="stat"><b>{stats.limpios}</b><small>limpiados 🌱</small></div>
        </div>
        <div className="progreso">
          <div className="progreso-txt">
            <span>Manta está <b>{stats.pct}%</b> más limpia</span>
            <span>≈ <b>{stats.kg} kg</b> de basura retirados*</span>
          </div>
          <div className="barra"><div style={{ width: `${stats.pct}%` }} /></div>
        </div>
      </header>

      <div className="layout">
        <section className="mapa-wrap">
          {verComo && (
            <div className="como">
              <button className="cerrar" onClick={() => setVerComo(false)} aria-label="Cerrar">×</button>
              <div className="paso"><span>📸</span><b>1. Reporta</b><small>Foto y ubicación del punto con basura</small></div>
              <div className="flecha">→</div>
              <div className="paso"><span>🤝</span><b>2. Adopta</b><small>Un vecino se compromete a limpiarlo</small></div>
              <div className="flecha">→</div>
              <div className="paso"><span>🌱</span><b>3. Limpia</b><small>Sube el después y el punto se vuelve verde</small></div>
            </div>
          )}
          <div className="filtros">
            {FILTROS.map((f) => (
              <button key={f.id} className={`filtro ${filtro === f.id ? "activo" : ""}`} onClick={() => setFiltro(f.id)}>
                {f.txt} <small>{f.id === "todos" ? puntos.length : puntos.filter((p) => p.estado === f.id).length}</small>
              </button>
            ))}
          </div>
          {modo === "reportar" && (
            <div className="aviso-mapa">
              {nuevaUbic ? "📍 Ubicación marcada" : "Toca el mapa o usa tu GPS para ubicar el punto"}
            </div>
          )}
          <div ref={mapDiv} id="mapa" className="mapa" />
          <div className="leyenda">
            <span><i className="dot" style={{ background: COLORES.rojo }} />Sin atender</span>
            <span><i className="dot" style={{ background: COLORES.amarillo }} />Adoptado</span>
            <span><i className="dot" style={{ background: COLORES.verde }} />Limpio</span>
            <span>· Se actualiza en vivo ⚡</span>
            <button className="filtro" onClick={cercaDeMi}>📍 Cerca de mí</button>
          </div>

          <Carrusel />
        </section>

        <aside>
          {msg && <p className={msg.tipo === "ok" ? "ok" : "error"}>{msg.txt}</p>}

          {modo === "login" && !user && (
            <Login onOk={() => { setMsg({ tipo: "ok", txt: "¡Listo! Ya puedes reportar." }); setModo("ver"); }} />
          )}

          {modo === "reportar" && user && (
            <Reportar
              user={user}
              puntos={puntos}
              onVerExistente={(id) => { setModo("ver"); setNuevaUbic(null); setSelId(id); }}
              ubic={nuevaUbic}
              setUbic={(u) => { setNuevaUbic(u); mapRef.current?.setView(u, 16); }}
              onCancel={() => { setModo("ver"); setNuevaUbic(null); }}
              onOk={(p) => {
                setModo("ver");
                setNuevaUbic(null);
                setSelId(p.id);
                setMsg({ tipo: "ok", txt: "¡Punto reportado! Ya aparece en el mapa." });
              }}
            />
          )}

          {modo === "ver" && sel && (
            <Detalle
              p={sel}
              user={user}
              confs={confsDe(sel.id)}
              pedirLogin={pedirLogin}
              onClose={() => setSelId(null)}
              setMsg={setMsg}
              onLimpio={() => { setFiesta(true); setTimeout(() => setFiesta(false), 3500); }}
              minga={mingas.filter((m) => m.punto_id === sel.id && new Date(m.fecha) > new Date(Date.now() - 3 * 3600000))[0] || null}
              asist={asist}
            />
          )}

          {modo === "ver" && !sel && (
            <>
              <div className="panel">
                <h2>¿Viste basura acumulada?</h2>
                <p className="muted">Repórtala con una foto. Alguien de tu barrio la adopta, la limpia y el punto se vuelve verde.</p>
                <button className="btn grande" onClick={empezarReporte}>📸 Reportar un punto</button>
              </div>

              <div className="panel qr">
                <img src="/qr.png" alt="QR de Punto Verde Manta" />
                <div>
                  <h2>Escanea y reporta</h2>
                  <p className="muted">Abre Punto Verde desde tu celular y marca un punto de tu barrio.</p>
                  <small className="muted">punto-verde-manta.vercel.app</small>
                </div>
              </div>

              <div className="panel">
                <h2>🧹 Próximas mingas</h2>
                {mingas.filter((m) => new Date(m.fecha) > new Date(Date.now() - 3 * 3600000)).length === 0 ? (
                  <p className="muted">Aún no hay mingas. Abre un punto rojo y convoca a tus vecinos a limpiarlo juntos.</p>
                ) : (
                  <ul className="lista">
                    {mingas.filter((m) => new Date(m.fecha) > new Date(Date.now() - 3 * 3600000)).slice(0, 5).map((m) => {
                      const p = puntos.find((x) => x.id === m.punto_id);
                      const n = asist.filter((a) => a.minga_id === m.id).length;
                      return (
                        <li key={m.id} onClick={() => setSelId(m.punto_id)}>
                          <div className="fecha-chip">
                            <b>{new Date(m.fecha).toLocaleDateString("es-EC", { day: "2-digit" })}</b>
                            <small>{new Date(m.fecha).toLocaleDateString("es-EC", { month: "short" })}</small>
                          </div>
                          <div style={{ flex: 1 }}>
                            <div>{p?.barrio || "Manta"} · {new Date(m.fecha).toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit" })}</div>
                            <small>🙋 {n} {n === 1 ? "vecino va" : "vecinos van"}{m.nota ? ` · ${m.nota}` : ""}</small>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {mio && (
                <div className="panel">
                  <h2>⭐ Tu impacto</h2>
                  <div className="mini-stats">
                    <div><b>{mio.rep}</b><small>reportados</small></div>
                    <div><b>{mio.ado}</b><small>adoptados</small></div>
                    <div><b>{mio.lim}</b><small>limpiados</small></div>
                  </div>
                  <div className="insignias">
                    {mio.insignias.map((i) => (
                      <span key={i.txt} className={`insignia ${i.ok ? "ok" : ""}`} title={i.txt}>{i.ico} {i.txt}</span>
                    ))}
                  </div>
                </div>
              )}

              <div className="panel">
                <h2>🏆 Barrios más limpios</h2>
                {ranking.length === 0 ? (
                  <p className="muted">Aún no hay puntos limpiados. ¡Sé el primero!</p>
                ) : (
                  <ul className="lista ranking">
                    {ranking.map(([b, n], i) => (
                      <li key={b}><span>{["🥇", "🥈", "🥉"][i] || "🌱"} {b}</span><b>{n}</b></li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="panel">
                <div className="fila" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <h2 style={{ margin: 0 }}>{orden === "urgentes" ? "🚨 Más urgentes" : "🕒 Últimos reportes"}</h2>
                  <div className="toggle">
                    <button className={orden === "recientes" ? "activo" : ""} onClick={() => setOrden("recientes")}>Recientes</button>
                    <button className={orden === "urgentes" ? "activo" : ""} onClick={() => setOrden("urgentes")}>Urgentes</button>
                  </div>
                </div>
                {orden === "urgentes" && <p className="muted" style={{ marginTop: 0 }}>Ordenados por gravedad, vecinos que lo confirmaron y días sin atender.</p>}
                {puntos.length === 0 && <p className="muted">Todavía no hay reportes.</p>}
                <ul className="lista">
                  {listaOrdenada.slice(0, 8).map((p) => (
                    <li key={p.id} onClick={() => setSelId(p.id)}>
                      <img src={p.foto_despues || p.foto_antes} alt="" />
                      <div style={{ flex: 1 }}>
                        <div>{TIPO_ICO[p.tipo] || ""} {p.barrio || p.ciudad} <span className={`chip ${p.estado}`}>{ESTADO_TXT[p.estado]}</span></div>
                        <small>{p.descripcion?.slice(0, 50) || "Sin descripción"} · {hace(p.created_at)}</small>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </aside>
      </div>

      <div className="toasts">
        {toasts.map((t) => <div key={t.id} className="toast">{t.txt}</div>)}
      </div>

      {fiesta && (
        <div className="fiesta" aria-hidden>
          {Array.from({ length: 36 }).map((_, i) => (
            <span key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 9) * 0.15}s` }}>
              {["🌱", "🎉", "♻️", "💚"][i % 4]}
            </span>
          ))}
          <div className="fiesta-txt">¡Punto limpio! 💚 Gracias por cuidar Manta</div>
        </div>
      )}

      <footer className="footer">
        Nació en Manta, Ecuador · Hecho con Supabase (Auth, Database, Storage, Realtime) + Vercel
        <br /><small>* Estimación según la gravedad de cada punto (baja 5 kg, media 20 kg, alta 50 kg).</small>
      </footer>
    </main>
  );
}

// ---------- Login / Registro ----------
function Login({ onOk }) {
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState(null);

  async function anonimo() {
    setError(null);
    setCargando(true);
    const { error } = await supabase.auth.signInAnonymously();
    setCargando(false);
    if (error) return setError("El modo anónimo no está disponible ahora. Crea una cuenta con tu correo.");
    onOk();
  }

  async function enviar(tipo) {
    setError(null);
    setCargando(true);
    const fn = tipo === "registro"
      ? supabase.auth.signUp({ email, password: pass })
      : supabase.auth.signInWithPassword({ email, password: pass });
    const { data, error } = await fn;
    setCargando(false);
    if (error) return setError(error.message);
    if (tipo === "registro" && !data.session) {
      return setError("Cuenta creada. Revisa tu correo para confirmarla.");
    }
    onOk();
  }

  return (
    <div className="panel">
      <h2>Entra para reportar y adoptar</h2>
      <label className="campo"><span>Correo</span>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@correo.com" />
      </label>
      <label className="campo"><span>Contraseña (mín. 6 caracteres)</span>
        <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} />
      </label>
      {error && <p className="error">{error}</p>}
      <div className="fila">
        <button className="btn" disabled={cargando || !email || pass.length < 6} onClick={() => enviar("login")}>Entrar</button>
        <button className="btn sec" disabled={cargando || !email || pass.length < 6} onClick={() => enviar("registro")}>Crear cuenta</button>
      </div>
      <div className="anon">
        <p><b>🕶️ ¿Prefieres no dar tu nombre?</b> Reporta de forma anónima: nadie verá quién lo reportó.</p>
        <button className="btn sec" disabled={cargando} onClick={anonimo}>Reportar de forma anónima</button>
      </div>
    </div>
  );
}

// ---------- Reportar ----------
function Reportar({ user, puntos, onVerExistente, ubic, setUbic, onCancel, onOk }) {
  const [foto, setFoto] = useState(null);
  const [preview, setPreview] = useState(null);
  const [barrio, setBarrio] = useState("");
  const [desc, setDesc] = useState("");
  const [gravedad, setGravedad] = useState("media");
  const [tipo, setTipo] = useState("mixto");
  const cercano = ubic
    ? puntos.filter((p) => p.estado !== "verde")
        .map((p) => ({ p, d: distanciaM(ubic, [p.lat, p.lng]) }))
        .filter((x) => x.d < 60)
        .sort((a, b) => a.d - b.d)[0]
    : null;
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState(null);

  function usarGPS() {
    if (!navigator.geolocation) return setError("Tu navegador no permite GPS. Toca el mapa.");
    navigator.geolocation.getCurrentPosition(
      (pos) => setUbic([pos.coords.latitude, pos.coords.longitude]),
      () => setError("No se pudo obtener tu ubicación. Toca el mapa para marcarla."),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  async function guardar() {
    setError(null);
    if (!foto) return setError("Agrega una foto del punto.");
    if (!ubic) return setError("Marca la ubicación en el mapa o usa tu GPS.");
    setCargando(true);
    try {
      const url = await subirFoto(foto, user.id, "antes");
      const { data, error } = await supabase.from("puntos").insert({
        ciudad: "Manta",
        barrio: barrio || null,
        descripcion: desc || null,
        gravedad,
        tipo,
        lat: ubic[0],
        lng: ubic[1],
        foto_antes: url,
        reportado_por: user.id,
      }).select().single();
      if (error) throw error;
      onOk(data);
    } catch (e) {
      setError(e.message || "No se pudo guardar el reporte.");
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="panel">
      <h2>📸 Reportar un punto</h2>
      <label className="campo"><span>Foto de la basura</span>
        <input type="file" accept="image/*" capture="environment" onChange={(e) => {
          const f = e.target.files?.[0];
          setFoto(f || null);
          setPreview(f ? URL.createObjectURL(f) : null);
        }} />
      </label>
      {preview && <div className="foto" style={{ marginBottom: 8 }}><img src={preview} alt="" /></div>}
      <div className="fila" style={{ alignItems: "center" }}>
        <button className="btn sec" type="button" onClick={usarGPS}>📍 Usar mi ubicación</button>
        <span className="muted">{ubic ? "Ubicación lista ✓" : "o toca el mapa"}</span>
      </div>
      <label className="campo"><span>Barrio</span>
        <select value={barrio} onChange={(e) => setBarrio(e.target.value)}>
          <option value="">Selecciona…</option>
          {BARRIOS.map((b) => <option key={b}>{b}</option>)}
        </select>
      </label>
      {cercano && (
        <div className="aviso-dup">
          <b>⚠️ Ya hay un punto a {Math.round(cercano.d)} m</b> ({cercano.p.barrio || "Manta"}, {ESTADO_TXT[cercano.p.estado].toLowerCase()}).
          ¿Es el mismo? Confírmalo en vez de duplicarlo.
          <button className="btn sec" type="button" onClick={() => onVerExistente(cercano.p.id)}>Ver ese punto</button>
        </div>
      )}
      <div className="campo"><span>¿Qué tipo de basura es?</span>
        <div className="opciones">
          {TIPOS.map((t) => (
            <button type="button" key={t.id} className={`opcion ${tipo === t.id ? "activo" : ""}`} onClick={() => setTipo(t.id)}>
              <span>{t.ico}</span>{t.txt}
            </button>
          ))}
        </div>
      </div>
      <div className="campo"><span>¿Qué tan grande es?</span>
        <div className="opciones">
          {GRAVEDADES.map((g) => (
            <button type="button" key={g.id} className={`opcion ${gravedad === g.id ? "activo" : ""}`} onClick={() => setGravedad(g.id)}>
              <span>{g.ico}</span>{g.txt}
            </button>
          ))}
        </div>
      </div>
      <label className="campo"><span>Descripción (opcional)</span>
        <textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Ej: esquina frente al parque, lleva 4 días" />
      </label>
      {error && <p className="error">{error}</p>}
      <div className="fila">
        <button className="btn" disabled={cargando} onClick={guardar}>{cargando ? "Subiendo…" : "Publicar punto"}</button>
        <button className="btn sec" onClick={onCancel}>Cancelar</button>
      </div>
    </div>
  );
}

// ---------- Detalle ----------
function Detalle({ p, user, confs, pedirLogin, onClose, setMsg, onLimpio, minga, asist }) {
  const [cargando, setCargando] = useState(false);
  const [fotoDespues, setFotoDespues] = useState(null);
  const yaConfirme = user && confs.some((c) => c.user_id === user.id);
  const esMio = user && p.adoptado_por === user.id;

  async function confirmar() {
    if (!user) return pedirLogin();
    setCargando(true);
    const { error } = yaConfirme
      ? await supabase.from("confirmaciones").delete().eq("punto_id", p.id).eq("user_id", user.id)
      : await supabase.from("confirmaciones").insert({ punto_id: p.id, user_id: user.id });
    setCargando(false);
    if (error) setMsg({ tipo: "error", txt: error.message });
  }

  async function adoptar() {
    if (!user) return pedirLogin();
    setCargando(true);
    const { error } = await supabase.from("puntos")
      .update({ estado: "amarillo", adoptado_por: user.id, adoptado_at: new Date().toISOString() })
      .eq("id", p.id);
    setCargando(false);
    if (error) setMsg({ tipo: "error", txt: error.message });
    else setMsg({ tipo: "ok", txt: "¡Adoptaste este punto! Cuando lo limpies, sube la foto del después." });
  }

  async function marcarLimpio() {
    if (!fotoDespues) return setMsg({ tipo: "error", txt: "Sube la foto del después." });
    setCargando(true);
    try {
      const url = await subirFoto(fotoDespues, user.id, "despues");
      const { error } = await supabase.from("puntos")
        .update({ estado: "verde", foto_despues: url, limpiado_at: new Date().toISOString(), adoptado_por: user.id })
        .eq("id", p.id);
      if (error) throw error;
      setMsg({ tipo: "ok", txt: "🌱 ¡Punto limpio! Gracias por cuidar Manta." });
      onLimpio?.();
    } catch (e) {
      setMsg({ tipo: "error", txt: e.message });
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="panel">
      <div className="fila" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <h2 style={{ margin: 0 }}>{p.barrio || p.ciudad}</h2>
        <span className={`chip ${p.estado}`}>{ESTADO_TXT[p.estado]}</span>
      </div>
      <p className="muted">
        {TIPO_ICO[p.tipo] || "🗑️"} {TIPOS.find((t) => t.id === p.tipo)?.txt || "Mixto"} · gravedad {p.gravedad || "media"} · reportado {hace(p.created_at)}
      </p>
      {p.estado !== "verde" && diasDesde(p.created_at) >= 3 && (
        <p className="urgente">⏰ Lleva {diasDesde(p.created_at)} días sin limpiarse</p>
      )}
      {p.descripcion && <p>{p.descripcion}</p>}

      {p.foto_despues ? (
        <AntesDespues antes={p.foto_antes} despues={p.foto_despues} />
      ) : (
        <div className="fotos">
          <div className="foto"><img src={p.foto_antes} alt="Antes" /><em>Antes</em></div>
          <div className="foto"><span>Después<br />(pendiente)</span></div>
        </div>
      )}

      <div className="pasos-estado">
        <span className="hecho">📸 Reportado</span>
        <span className={p.estado !== "rojo" ? "hecho" : ""}>🤝 Adoptado</span>
        <span className={p.estado === "verde" ? "hecho" : ""}>🌱 Limpio</span>
      </div>

      <p className="muted">👀 {confs.length} {confs.length === 1 ? "vecino lo confirmó" : "vecinos lo confirmaron"}</p>

      <div className="fila">
        {p.estado !== "verde" && (
          <button className="btn sec" disabled={cargando} onClick={confirmar}>
            {yaConfirme ? "✓ Lo confirmaste" : "👀 Yo también lo vi"}
          </button>
        )}
        {p.estado === "rojo" && (
          <button className="btn ama" disabled={cargando} onClick={adoptar}>🤝 Adoptar (yo lo limpio)</button>
        )}
      </div>

      {p.estado === "amarillo" && !esMio && (
        <p className="muted" style={{ marginTop: 10 }}>Un vecino ya adoptó este punto y está por limpiarlo.</p>
      )}

      {p.estado === "amarillo" && esMio && (
        <div style={{ marginTop: 12 }}>
          <label className="campo"><span>Foto del después</span>
            <input type="file" accept="image/*" capture="environment" onChange={(e) => setFotoDespues(e.target.files?.[0] || null)} />
          </label>
          <button className="btn grande" disabled={cargando} onClick={marcarLimpio}>
            {cargando ? "Subiendo…" : "✅ Marcar como limpio"}
          </button>
        </div>
      )}

      {p.estado !== "verde" && (
        <Minga p={p} user={user} minga={minga} asist={asist} pedirLogin={pedirLogin} setMsg={setMsg} />
      )}

      <div className="fila" style={{ marginTop: 12 }}>
        <button className="btn sec" onClick={onClose}>← Volver</button>
        <a className="btn wa" target="_blank" rel="noreferrer"
          href={`https://wa.me/?text=${encodeURIComponent(
            (p.estado === "verde"
              ? `🌱 ¡Este punto en ${p.barrio || "Manta"} ya está limpio gracias a un vecino! Mira el antes y después: `
              : `🔴 Hay basura acumulada en ${p.barrio || "Manta"}. ¿Me ayudas a limpiarla? Adóptala aquí: `) +
            `${typeof window !== "undefined" ? window.location.origin : ""}/?p=${p.id}`
          )}`}>
          Compartir por WhatsApp
        </a>
      </div>
    </div>
  );
}

// ---------- Comparador antes / después ----------
function AntesDespues({ antes, despues }) {
  const [pos, setPos] = useState(50);
  return (
    <div className="compara">
      <img src={despues} alt="Después" />
      <img src={antes} alt="Antes" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }} />
      <div className="compara-linea" style={{ left: `${pos}%` }} />
      <em className="et-antes">Antes</em>
      <em className="et-despues">Después</em>
      <input type="range" min="0" max="100" value={pos} onChange={(e) => setPos(Number(e.target.value))} aria-label="Comparar antes y después" />
    </div>
  );
}

// ---------- Carrusel: qué busca Punto Verde ----------
const SLIDES = [
  {
    img: "/demo/antes1.svg", tag: "El problema",
    titulo: "Más de 90 puntos críticos de basura en Manta",
    texto: "El Municipio reconoce más de 90 puntos de acumulación. Cuando la recolección falla, la basura se queda días en la calle y atrae más basura.",
  },
  {
    img: "/demo/antes3.svg", tag: "La idea",
    titulo: "No es una app de quejas: es una app para limpiar",
    texto: "Las apps de reportes avisan al municipio y esperan. Punto Verde conecta al vecino que ve la basura con el vecino que puede limpiarla hoy.",
  },
  {
    img: "/demo/despues5.svg", tag: "Cómo funciona",
    titulo: "Reporta · Adopta · Limpia",
    texto: "Una foto y la ubicación bastan. Alguien adopta el punto, sube la foto del después y el mapa se pinta de verde en vivo para todos.",
  },
  {
    img: "/demo/despues6.svg", tag: "Comunidad",
    titulo: "Los barrios compiten por estar más limpios",
    texto: "Mingas entre vecinos, ranking de barrios, insignias para voluntarios y una lista de puntos urgentes para que el esfuerzo vaya donde más se necesita.",
  },
  {
    img: "/demo/antes5.svg", tag: "Impacto",
    titulo: "Nació en Manta, sirve para cualquier ciudad",
    texto: "Escuelas, universidades, negocios y municipios pueden usar el mismo mapa para organizar jornadas de limpieza y medir resultados.",
  },
];

function Carrusel() {
  const [i, setI] = useState(0);
  const [pausa, setPausa] = useState(false);
  useEffect(() => {
    if (pausa) return;
    const t = setInterval(() => setI((x) => (x + 1) % SLIDES.length), 5000);
    return () => clearInterval(t);
  }, [pausa]);
  const s = SLIDES[i];
  return (
    <div className="carrusel" onMouseEnter={() => setPausa(true)} onMouseLeave={() => setPausa(false)}>
      <div className="carrusel-img" key={i}>
        <img src={s.img} alt="" />
        <span className="carrusel-tag">{s.tag}</span>
      </div>
      <div className="carrusel-txt" key={`t${i}`}>
        <small>¿Qué busca Punto Verde? · {i + 1}/{SLIDES.length}</small>
        <h3>{s.titulo}</h3>
        <p>{s.texto}</p>
        <div className="carrusel-nav">
          <button onClick={() => setI((i - 1 + SLIDES.length) % SLIDES.length)} aria-label="Anterior">‹</button>
          <div className="puntos">
            {SLIDES.map((_, k) => (
              <button key={k} className={k === i ? "activo" : ""} onClick={() => setI(k)} aria-label={`Ir a ${k + 1}`} />
            ))}
          </div>
          <button onClick={() => setI((i + 1) % SLIDES.length)} aria-label="Siguiente">›</button>
        </div>
      </div>
    </div>
  );
}

// ---------- Minga: jornada comunitaria de limpieza ----------
function Minga({ p, user, minga, asist, pedirLogin, setMsg }) {
  const [abierto, setAbierto] = useState(false);
  const [fecha, setFecha] = useState("");
  const [nota, setNota] = useState("");
  const [cargando, setCargando] = useState(false);
  const n = minga ? asist.filter((a) => a.minga_id === minga.id).length : 0;
  const voy = minga && user && asist.some((a) => a.minga_id === minga.id && a.user_id === user.id);

  async function crear() {
    if (!user) return pedirLogin();
    if (!fecha) return setMsg({ tipo: "error", txt: "Elige fecha y hora para la minga." });
    setCargando(true);
    const { data, error } = await supabase.from("mingas")
      .insert({ punto_id: p.id, fecha: new Date(fecha).toISOString(), nota: nota || null, creado_por: user.id })
      .select().single();
    if (!error && data) await supabase.from("minga_asistentes").insert({ minga_id: data.id, user_id: user.id });
    setCargando(false);
    if (error) setMsg({ tipo: "error", txt: error.message });
    else { setAbierto(false); setMsg({ tipo: "ok", txt: "🧹 ¡Minga convocada! Compártela por WhatsApp para sumar vecinos." }); }
  }

  async function apuntarme() {
    if (!user) return pedirLogin();
    setCargando(true);
    const { error } = voy
      ? await supabase.from("minga_asistentes").delete().eq("minga_id", minga.id).eq("user_id", user.id)
      : await supabase.from("minga_asistentes").insert({ minga_id: minga.id, user_id: user.id });
    setCargando(false);
    if (error) setMsg({ tipo: "error", txt: error.message });
  }

  if (minga) {
    const f = new Date(minga.fecha);
    return (
      <div className="minga">
        <b>🧹 Minga convocada</b>
        <p>{f.toLocaleDateString("es-EC", { weekday: "long", day: "numeric", month: "long" })} · {f.toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit" })}</p>
        {minga.nota && <p className="muted">{minga.nota}</p>}
        <p>🙋 <b>{n}</b> {n === 1 ? "vecino confirmado" : "vecinos confirmados"}</p>
        <button className={`btn ${voy ? "sec" : ""}`} disabled={cargando} onClick={apuntarme}>
          {voy ? "✓ Voy a ir (cancelar)" : "🙋 Me apunto"}
        </button>
      </div>
    );
  }

  return (
    <div className="minga">
      {!abierto ? (
        <>
          <b>¿Es mucho para una sola persona?</b>
          <p className="muted">Convoca una minga y limpien el punto entre vecinos.</p>
          <button className="btn sec" onClick={() => (user ? setAbierto(true) : pedirLogin())}>🧹 Organizar minga</button>
        </>
      ) : (
        <>
          <b>🧹 Organizar minga</b>
          <label className="campo"><span>Fecha y hora</span>
            <input type="datetime-local" value={fecha} onChange={(e) => setFecha(e.target.value)} />
          </label>
          <label className="campo"><span>Nota (opcional)</span>
            <input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej: traigan guantes y fundas" />
          </label>
          <div className="fila">
            <button className="btn" disabled={cargando} onClick={crear}>Convocar</button>
            <button className="btn sec" onClick={() => setAbierto(false)}>Cancelar</button>
          </div>
        </>
      )}
    </div>
  );
}
