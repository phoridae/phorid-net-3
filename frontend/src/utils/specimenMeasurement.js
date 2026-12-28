// Shared by the editor and API. Keep the bound exact until it is bound as a SQL decimal.
function parseSpecimenBound(text) {
  const match = /^([+-]?)(?:(\d+)(?:\.(\d{0,6}))?|\.(\d{1,6}))$/.exec(text.trim());
  if (!match) return null;
  const [, sign, integer, fractionWithInteger, fractionWithoutInteger] = match;
  const whole = integer?.replace(/^0+/, "") || "0";
  if (whole.length > 6) return null;
  const fraction = fractionWithInteger ?? fractionWithoutInteger ?? "";
  const padded = fraction.padEnd(6, "0");
  // At most twelve integer digits in millionths, within Number's exact integer range.
  const millionths = Number(whole + padded);
  const negative = sign === "-" && millionths !== 0;
  return {
    value: `${negative ? "-" : ""}${whole}.${padded}`,
    decimalPlaces: fraction.length,
    millionths: negative ? -millionths : millionths,
  };
}

function formatSpecimenBound(value, decimalPlaces) {
  if (value == null) return "";
  const text = String(value);
  if (decimalPlaces == null) return text;
  const [integer, fraction = ""] = text.split(".");
  if (decimalPlaces === 0 || fraction.length > decimalPlaces) return text;
  return `${integer}.${fraction.padEnd(decimalPlaces, "0")}`;
}

function specimenMeasurement(observation) {
  const min = formatSpecimenBound(observation?.numeric_min, observation?.numeric_min_decimal_places);
  const max = formatSpecimenBound(observation?.numeric_max, observation?.numeric_max_decimal_places);
  const samePrecision = (observation?.numeric_min_decimal_places ?? null) === (observation?.numeric_max_decimal_places ?? null);
  return { mode: min === max && samePrecision ? "single" : "range", min, max };
}

function formatSpecimenMeasurement(observation, unit) {
  const { min, max, mode } = specimenMeasurement(observation);
  if (!min && !max) return "Unknown range";
  let value;
  if (!min) value = `Max ${max}`;
  else if (!max) value = `Min ${min}`;
  else value = mode === "single" ? min : `${min}–${max}`;
  return unit ? `${value} ${unit}` : value;
}

module.exports = { parseSpecimenBound, specimenMeasurement, formatSpecimenMeasurement };
