function validCoordinate(value, max) {
  return (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) && Number.isFinite(Number(value)) && Math.abs(Number(value)) <= max;
}
module.exports={ validCoordinate };
