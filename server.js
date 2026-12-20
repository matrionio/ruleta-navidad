const express = require('express');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'ruleta.html'));
});

// ====== LISTA DE INVITADOS (16) ======
const INVITADOS = [
  "Reynelis/Nelly",
  "Elizabeth Castaño",
  "Reynardo Pérez",
  "Eliecer Pérez",
  "Raymer Elías",
  "Dioni Perez",
  "Yerica Martínez",
  "Yenni Castaño",
  "Elizabeth Jiménez",
  "Brailin Martínez",
  "Yendri",
  "La China",
  "Anyelina Pérez",
  "Lía Marie",
  "Fatima Vargas",
  "Ismael César",
  "Ruben Martinez",
  "Thiago Perez"
];

// ====== REGLAS DE EXCLUSIÓN ======
// Pares que NO se pueden regalar entre sí (sin importar el orden)
const RESTRICCIONES = [
  ["Fatima Vargas", "Lía Marie"]
];

// ====== ESTADO EN MEMORIA ======
// asignacion[numero] = { destinatario, tomadoPor }
let asignacion = {};      // número -> { destinatario, tomadoPor }
let yaGiraron = {};       // nombre -> número
let inicializado = false;

// ====== SHUFFLE SIN AUTO-REGALO ======
function shuffleSinAutoRegalo(lista) {
  // Fisher-Yates
  const arr = [...lista];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  // Corregir si alguien se regala a sí mismo
  for (let i = 0; i < arr.length; i++) {
    if (arr[i] === lista[i]) {
      // intercambiar con otro que no sea él mismo
      for (let j = 0; j < arr.length; j++) {
        if (j !== i && arr[j] !== lista[i] && arr[i] !== lista[j]) {
          [arr[i], arr[j]] = [arr[j], arr[i]];
          break;
        }
      }
    }
  }
  return arr;
}

function inicializar() {
  if (inicializado) return;
  let destinatarios;
  let intentos = 0;
  const maxIntentos = 500;

  do {
    destinatarios = shuffleSinAutoRegalo(INVITADOS);
    intentos++;
  } while (!esAsignacionValida(destinatarios) && intentos < maxIntentos);

  asignacion = {};
  yaGiraron = {};
  for (let i = 0; i < INVITADOS.length; i++) {
    asignacion[i + 1] = {
      destinatario: destinatarios[i],
      tomadoPor: null
    };
  }
  inicializado = true;
}

// Verifica que ninguna restricción se cumpla
function esAsignacionValida(destinatarios) {
  for (let i = 0; i < INVITADOS.length; i++) {
    const persona = INVITADOS[i];
    const destinatario = destinatarios[i];
    for (const [a, b] of RESTRICCIONES) {
      if ((persona === a && destinatario === b) ||
          (persona === b && destinatario === a)) {
        return false;
      }
    }
  }
  return true;
}

// ====== ENDPOINTS ======

// Estado público (sin revelar destinatarios)
app.get('/api/estado', (req, res) => {
  inicializar();
  const ocupados = Object.entries(asignacion)
    .filter(([, v]) => v.tomadoPor)
    .map(([num, v]) => ({ numero: Number(num), tomadoPor: v.tomadoPor }));
  res.json({
    total: INVITADOS.length,
    ocupados,
    disponibles: INVITADOS.length - ocupados.length
  });
});

// Girar: la persona escribe su nombre y recibe número + destinatario
app.post('/api/girar', (req, res) => {
  inicializar();
  const nombre = (req.body.nombre || '').trim();

  if (!nombre) return res.status(400).json({ error: 'Escribe tu nombre' });

  // ¿Ya giró?
  if (yaGiraron[nombre]) {
    const num = yaGiraron[nombre];
    return res.json({
      yaGiro: true,
      numero: num,
      destinatario: asignacion[num].destinatario
    });
  }

  if (!INVITADOS.includes(nombre)) {
    return res.status(400).json({ error: 'Nombre no está en la lista' });
  }

  // Filtrar números libres que:
  // 1) no se regalen a sí mismo
  // 2) no violen ninguna restricción
  const libres = Object.entries(asignacion)
    .filter(([, v]) => {
      if (v.tomadoPor) return false;
      if (v.destinatario === nombre) return false;
      for (const [a, b] of RESTRICCIONES) {
        if ((nombre === a && v.destinatario === b) ||
            (nombre === b && v.destinatario === a)) {
          return false;
        }
      }
      return true;
    })
    .map(([num]) => Number(num));

  if (libres.length === 0) {
    return res.status(409).json({ error: 'No quedan números disponibles' });
  }

  const numeroElegido = libres[Math.floor(Math.random() * libres.length)];
  asignacion[numeroElegido].tomadoPor = nombre;
  yaGiraron[nombre] = numeroElegido;

  res.json({
    yaGiro: false,
    numero: numeroElegido,
    destinatario: asignacion[numeroElegido].destinatario
  });
});

// Panel organizador (protegido con clave simple)
const CLAVE_ORG = process.env.CLAVE_ORG || 'navidad2024';

app.get('/api/organizador', (req, res) => {
  if (req.query.clave !== CLAVE_ORG) {
    return res.status(403).json({ error: 'Clave incorrecta' });
  }
  inicializar();
  const detalle = INVITADOS.map(nombre => {
    const num = yaGiraron[nombre];
    return {
      nombre,
      yaGiro: !!num,
      numero: num || null,
      destinatario: num ? asignacion[num].destinatario : null
    };
  });
  res.json({ detalle });
});

// Reiniciar (solo organizador)
app.post('/api/reiniciar', (req, res) => {
  if (req.body.clave !== CLAVE_ORG) {
    return res.status(403).json({ error: 'Clave incorrecta' });
  }
  inicializado = false;
  inicializar();
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`🎄 Ruleta corriendo en http://localhost:${PORT}`);
  console.log(`🔑 Clave organizador: ${CLAVE_ORG}`);
});