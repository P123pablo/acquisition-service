const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { getCACertificates, setDefaultCACertificates } = require('node:tls');

if (URL.canParse(process.env.KUNNA_URL) &&
    new URL(process.env.KUNNA_URL).origin === 'https://api.kunna.io') {
    // Completar la cadena TLS que Kunna no envía, conservando la validación.
    const intermediate = readFileSync(
        join(__dirname, '../certs/DonDominioRSADVSSLCA2.pem'), 'utf8'
    );
    setDefaultCACertificates([...getCACertificates('default'), intermediate]);
}

const DAY_MS = 24 * 60 * 60 * 1000;

function kunnaError(message, status = 502) {
    const error = new Error(message);
    error.status = status;
    return error;
}

// Corte horario en Madrid; agregaciones de días UTC como en Trello.
function getTimeRange(now = new Date()) {
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: process.env.KUNNA_TIMEZONE || 'Europe/Madrid',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', hourCycle: 'h23'
    }).formatToParts(now);
    const calendar = Object.fromEntries(parts.map(part => [part.type, part.value]));
    const predictionDate = new Date(Date.UTC(
        Number(calendar.year), Number(calendar.month) - 1, Number(calendar.day)
    ));
    if (Number(calendar.hour) >= 23) {
        predictionDate.setUTCDate(predictionDate.getUTCDate() + 1);
    }
    // Fin exclusivo: [objetivo - 3 días, objetivo). Incluye ayer completo.
    return {
        start: new Date(predictionDate.getTime() - 3 * DAY_MS),
        end: new Date(predictionDate),
        predictionDate
    };
}

async function fetchKunna(timeRange) {
    const { KUNNA_URL, KUNNA_ALIAS, TOKEN } = process.env;
    if (!KUNNA_URL || !KUNNA_ALIAS || !TOKEN) {
        throw kunnaError('Faltan KUNNA_URL, KUNNA_ALIAS o TOKEN', 500);
    }
    const timeoutMs = Number(process.env.KUNNA_TIMEOUT_MS || 15000);
    if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) {
        throw kunnaError('KUNNA_TIMEOUT_MS debe ser un entero positivo', 500);
    }
    try {
        const response = await fetch(KUNNA_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-token-open-api': TOKEN
            },
            body: JSON.stringify({
                time_range: {
                    start: timeRange.start.toISOString(),
                    end: timeRange.end.toISOString()
                },
                aggregation: {
                    operations: 'sum', interval_minutes: 1440, group_by: 'device_id'
                },
                filters: [
                    { field: 'device_id', values: [KUNNA_ALIAS] },
                    { field: 'magnitude', values: ['electricityfacility'] }
                ],
                export_format: 'json'
            }),
            signal: AbortSignal.timeout(timeoutMs)
        });
        if (!response.ok) {
            throw kunnaError(`KUNNA ha respondido HTTP ${response.status}`);
        }
        return await response.json();
    } catch (error) {
        if (error.status) throw error;
        if (error.name === 'TimeoutError' || error.name === 'AbortError') {
            throw kunnaError('KUNNA no ha respondido a tiempo', 504);
        }
        // Nunca incluir cabeceras ni el token en la respuesta o los logs.
        throw kunnaError('No se pudo obtener una respuesta JSON válida de KUNNA');
    }
}

function processMeasurements(data, timeRange) {
    const records = data?.data?.records;
    if (!Array.isArray(records)) throw kunnaError('KUNNA no ha devuelto data.records');

    const byDay = new Map();
    for (const record of records) {
        if (!record || typeof record !== 'object') {
            throw kunnaError('KUNNA ha devuelto una medida inválida');
        }
        const timestamp = new Date(record.timestamp);
        if (typeof record.timestamp !== 'string' ||
            !Number.isFinite(timestamp.getTime()) ||
            typeof record.value !== 'number' || !Number.isFinite(record.value)) {
            throw kunnaError('KUNNA ha devuelto una fecha o consumo inválido');
        }
        if (timestamp < timeRange.start || timestamp >= timeRange.end) {
            throw kunnaError('KUNNA ha devuelto medidas fuera del intervalo solicitado');
        }
        if ((record.device_id != null && String(record.device_id) !== process.env.KUNNA_ALIAS) ||
            (record.magnitude != null && record.magnitude !== 'electricityfacility') ||
            (record.metric != null && record.metric !== 'kWh')) {
            throw kunnaError('KUNNA ha devuelto medidas de otro contador, magnitud o unidad');
        }
        const day = timestamp.toISOString().slice(0, 10);
        if (byDay.has(day)) {
            throw kunnaError('KUNNA ha devuelto más de una medida agregada por día');
        }
        byDay.set(day, { timestamp, consumption: record.value });
    }
    // Ordenar y exigir exactamente los tres días consecutivos anteriores.
    return [1, 2, 3].map(offset => {
        const day = new Date(timeRange.end.getTime() - offset * DAY_MS)
            .toISOString().slice(0, 10);
        const measurement = byDay.get(day);
        if (!measurement) throw kunnaError(`Falta la medida diaria de ${day}`);
        return measurement;
    });
}

function buildFeatures(measurements, predictionDate) {
    return [
        ...measurements.map(measurement => measurement.consumption),
        predictionDate.getUTCHours(),
        (predictionDate.getUTCDay() + 6) % 7, // Pandas: lunes = 0.
        predictionDate.getUTCMonth() + 1,
        predictionDate.getUTCDate()
    ];
}

async function acquireSample(now = new Date()) {
    const timeRange = getTimeRange(now);
    const data = await fetchKunna(timeRange);
    const measurements = processMeasurements(data, timeRange);
    const features = buildFeatures(measurements, timeRange.predictionDate);
    return {
        source: 'KUNNA',
        deviceId: process.env.KUNNA_ALIAS,
        magnitude: 'electricityfacility',
        metric: 'kWh',
        timeStart: timeRange.start,
        timeEnd: timeRange.end,
        predictionDate: timeRange.predictionDate,
        measurements,
        features,
        featureCount: features.length
    };
}

module.exports = { acquireSample };
