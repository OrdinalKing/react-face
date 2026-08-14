'use strict';

/**
 * Face descriptor handling.
 *
 * A descriptor is 128 float32 values produced by face-api's recognition net in
 * the browser. We store it as a packed 512-byte buffer rather than JSON: it is
 * 5x smaller, fixed width, and comparison stays exact.
 */

const DESCRIPTOR_LENGTH = 128;
const BYTES = DESCRIPTOR_LENGTH * 4;

/** Descriptor values sit well inside this range; anything else is malformed. */
const VALUE_LIMIT = 4;

class InvalidDescriptorError extends Error {
  constructor(message) {
    super(message);
    this.name = 'InvalidDescriptorError';
    this.status = 400;
  }
}

/**
 * Validates untrusted client input and returns a plain number array.
 * Never trust the shape of a descriptor arriving over HTTP.
 */
function parseDescriptor(input) {
  if (!Array.isArray(input)) {
    throw new InvalidDescriptorError('descriptor must be an array of 128 numbers');
  }
  if (input.length !== DESCRIPTOR_LENGTH) {
    throw new InvalidDescriptorError(
      `descriptor must have exactly ${DESCRIPTOR_LENGTH} values, received ${input.length}`
    );
  }

  const values = new Array(DESCRIPTOR_LENGTH);
  for (let i = 0; i < DESCRIPTOR_LENGTH; i += 1) {
    const value = input[i];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new InvalidDescriptorError(`descriptor[${i}] is not a finite number`);
    }
    if (Math.abs(value) > VALUE_LIMIT) {
      throw new InvalidDescriptorError(`descriptor[${i}] is out of range`);
    }
    values[i] = value;
  }
  return values;
}

function parseDescriptorList(input, min, max) {
  if (!Array.isArray(input) || input.length < min) {
    throw new InvalidDescriptorError(`expected at least ${min} face samples`);
  }
  if (input.length > max) {
    throw new InvalidDescriptorError(`expected at most ${max} face samples`);
  }
  return input.map(parseDescriptor);
}

function descriptorToBuffer(values) {
  const buffer = Buffer.allocUnsafe(BYTES);
  for (let i = 0; i < DESCRIPTOR_LENGTH; i += 1) {
    buffer.writeFloatLE(values[i], i * 4);
  }
  return buffer;
}

function bufferToDescriptor(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length !== BYTES) {
    throw new Error('stored template is corrupt: expected a 512-byte buffer');
  }
  const values = new Array(DESCRIPTOR_LENGTH);
  for (let i = 0; i < DESCRIPTOR_LENGTH; i += 1) {
    values[i] = buffer.readFloatLE(i * 4);
  }
  return values;
}

function euclideanDistance(a, b) {
  let sum = 0;
  for (let i = 0; i < DESCRIPTOR_LENGTH; i += 1) {
    const delta = a[i] - b[i];
    sum += delta * delta;
  }
  return Math.sqrt(sum);
}

/** Averaging samples lands nearer the centre of a person's cluster. */
function averageDescriptors(list) {
  const total = new Array(DESCRIPTOR_LENGTH).fill(0);
  list.forEach((descriptor) => {
    for (let i = 0; i < DESCRIPTOR_LENGTH; i += 1) total[i] += descriptor[i];
  });
  return total.map((value) => value / list.length);
}

/**
 * Compares a login descriptor against every stored template for ONE user and
 * returns the closest. This is 1:1 verification -- the cost and the accuracy
 * are independent of how many users exist in the system.
 */
function bestMatch(templates, descriptor) {
  let bestDistance = Infinity;
  let bestId = null;

  templates.forEach((template) => {
    const distance = euclideanDistance(descriptor, bufferToDescriptor(template.descriptor));
    if (distance < bestDistance) {
      bestDistance = distance;
      bestId = template.id;
    }
  });

  return { distance: bestDistance, templateId: bestId };
}

module.exports = {
  DESCRIPTOR_LENGTH,
  InvalidDescriptorError,
  parseDescriptor,
  parseDescriptorList,
  descriptorToBuffer,
  bufferToDescriptor,
  euclideanDistance,
  averageDescriptors,
  bestMatch
};
