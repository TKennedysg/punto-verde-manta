-- Puntos de ejemplo para la demo (las fotos son ilustraciones marcadas "Foto de ejemplo")
insert into public.puntos (barrio, descripcion, lat, lng, gravedad, foto_antes, foto_despues, estado, adoptado_at, limpiado_at) values
('Tarqui', 'Ejemplo: fundas acumuladas junto a la playa, cerca del mercado', -0.9515, -80.7105, 'alta', 'https://punto-verde-manta.vercel.app/demo/antes1.svg', null, 'rojo', null, null),
('Los Esteros', 'Ejemplo: basura en la esquina de la avenida 103', -0.9560, -80.6985, 'media', 'https://punto-verde-manta.vercel.app/demo/antes2.svg', null, 'rojo', null, null),
('Jocay', 'Ejemplo: escombros y plásticos en terreno baldío', -0.9605, -80.7290, 'alta', 'https://punto-verde-manta.vercel.app/demo/antes3.svg', null, 'rojo', null, null),
('Manta Centro', 'Ejemplo: contenedor desbordado', -0.9490, -80.7230, 'media', 'https://punto-verde-manta.vercel.app/demo/antes4.svg', null, 'amarillo', now(), null),
('Barbasquillo', 'Ejemplo: punto limpiado por voluntarios', -0.9530, -80.7460, 'baja', 'https://punto-verde-manta.vercel.app/demo/antes5.svg', 'https://punto-verde-manta.vercel.app/demo/despues5.svg', 'verde', now(), now()),
('Los Esteros', 'Ejemplo: parque recuperado en jornada de limpieza', -0.9585, -80.7020, 'media', 'https://punto-verde-manta.vercel.app/demo/antes6.svg', 'https://punto-verde-manta.vercel.app/demo/despues6.svg', 'verde', now(), now());
