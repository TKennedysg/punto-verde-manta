# 🌿 Punto Verde Manta

**Adopta un punto, limpia Manta.** Mapa en vivo donde cualquier vecino reporta un punto de basura con foto, otro lo adopta, lo limpia y sube la foto del después: el punto pasa de 🔴 a 🟡 a 🟢 en tiempo real.

Nació en Manta, Ecuador (más de 90 puntos críticos de basura), pero cualquier ciudad puede usarlo.

## Cómo funciona
1. **Reporta**: foto + ubicación (GPS o tocando el mapa) + barrio + gravedad.
2. **Confirma**: los vecinos tocan "Yo también lo vi" para priorizar.
3. **Adopta**: un voluntario se compromete a limpiarlo (amarillo).
4. **Minga**: si es mucho para una persona, se convoca una minga (jornada comunitaria) con fecha y hora, y los vecinos se apuntan.
5. **Limpia**: sube la foto del después y el punto se vuelve verde. Ranking de barrios más limpios.

## Supabase
- **Auth**: registro e inicio de sesión con correo.
- **Database**: tablas `puntos` y `confirmaciones` con Row Level Security.
- **Storage**: bucket público `fotos` para el antes y el después.
- **Realtime**: el mapa y los contadores se actualizan en vivo.

## Código del backend
- `supabase/migrations/0001_punto_verde.sql`: tablas, políticas RLS, Realtime y bucket de fotos.
- `supabase/migrations/0002_mingas.sql`: mingas y asistentes con RLS y Realtime.
- `supabase/seed.sql`: puntos de ejemplo para la demo (fotos ilustrativas marcadas "Foto de ejemplo").

## Stack
Next.js + Supabase + Leaflet/OpenStreetMap, desplegado en Vercel.

## Correr localmente
```bash
cp .env.example .env.local   # pon tu URL y anon key de Supabase
npm install
npm run dev
```

Hecho en el Supabase Builder Day Manta 🇪🇨
