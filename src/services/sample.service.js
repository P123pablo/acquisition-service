const Sample = require('../models/sample.model');

async function saveSample(sampleData) {

    // Mongoose valida el documento antes de insertarlo.
    const sample = await Sample.create(sampleData);

    // Incluye _id, createdAt y updatedAt generados al guardar.
    return sample;
}

module.exports = {
    saveSample
};
