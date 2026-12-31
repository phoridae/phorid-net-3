function speciesName(species) {
  const name = `${species.genus}${species.specific_epithet ? ` ${species.specific_epithet}` : ` sp.${species.working_name ? ` ${species.working_name}` : ""}`}`;
  return species.specific_epithet && species.working_name ? `${name} (${species.working_name})` : name;
}

module.exports = { speciesName };
