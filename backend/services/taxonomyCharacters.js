const serialize = (row) => ({ ...row, id: String(row.id),
  ...(row.character_id != null ? { character_id: String(row.character_id) } : {}) });

async function charactersWithStates(db, characters) {
  if (!characters.length) return [];
  const [states] = await db.query(`SELECT * FROM character_states
    WHERE character_id IN (${characters.map(() => "CAST(? AS UNSIGNED)").join(",")})
    ORDER BY display_order, name, id`, characters.map((character) => character.id));
  const byCharacter = new Map();
  for (const state of states) {
    const id = String(state.character_id);
    if (!byCharacter.has(id)) byCharacter.set(id, []);
    byCharacter.get(id).push(serialize(state));
  }
  return characters.map((character) => ({ ...serialize(character), states: byCharacter.get(String(character.id)) || [] }));
}

function characterTextFilter(query) {
  const terms = query.split(/\s+/).filter(Boolean).slice(0, 8);
  return {
    conditions: terms.map(() => "(c.name LIKE ? ESCAPE '!' OR c.anatomical_region LIKE ? ESCAPE '!' OR c.description LIKE ? ESCAPE '!')"),
    params: terms.flatMap((term) => Array(3).fill(`%${term.replace(/[!%_]/g, "!$&")}%`)),
  };
}

async function characterLibrary(db, workspaceId, { query, filter, region, sourceWorkspaceId, page, pageSize }) {
  const [[workspace]] = await db.query("SELECT id FROM workspaces WHERE id = CAST(? AS UNSIGNED)", [workspaceId]);
  if (!workspace) return null;

  const { conditions, params } = characterTextFilter(query);
  if (region) {
    conditions.push("c.anatomical_region = ?");
    params.push(region);
  }
  if (sourceWorkspaceId) {
    conditions.push(`EXISTS (SELECT 1 FROM workspace_characters source_membership
      WHERE source_membership.character_id = c.id AND source_membership.workspace_id = CAST(? AS UNSIGNED))`);
    params.push(sourceWorkspaceId);
  }
  if (filter !== "all") conditions.push("current_membership.character_id IS NULL");
  if (filter === "observed") {
    conditions.push(`EXISTS (SELECT 1 FROM workspace_specimen_identifications wi
      JOIN specimen_observations so ON so.specimen_reference_id = wi.specimen_reference_id
      WHERE wi.workspace_id = CAST(? AS UNSIGNED) AND so.character_id = c.id)`);
    params.push(workspaceId);
  }
  const matching = `FROM characters c
    LEFT JOIN workspace_characters current_membership
      ON current_membership.character_id = c.id AND current_membership.workspace_id = CAST(? AS UNSIGNED)
    ${conditions.length ? `WHERE ${conditions.join(" AND ")}` : ""}`;
  const bindings = [workspaceId, ...params];
  const [[definitions], [[total]], [regions], [workspaces]] = await Promise.all([
    db.query(`SELECT c.*, CASE WHEN current_membership.character_id IS NULL THEN 0 ELSE 1 END AS in_workspace
      ${matching} ORDER BY c.name, c.id LIMIT ? OFFSET ?`, [...bindings, pageSize, (page - 1) * pageSize]),
    db.query(`SELECT COUNT(*) AS count ${matching}`, bindings),
    db.query(`SELECT DISTINCT anatomical_region FROM characters
      WHERE TRIM(anatomical_region) <> '' ORDER BY anatomical_region`),
    db.query(`SELECT w.id, w.name FROM workspaces w
      WHERE EXISTS (SELECT 1 FROM workspace_characters wc WHERE wc.workspace_id = w.id) ORDER BY w.name, w.id`),
  ]);

  // Counts use the full workspace specimen set and are batched for this page's definitions.
  const [characters, [counts]] = await Promise.all([
    charactersWithStates(db, definitions),
    definitions.length ? db.query(`SELECT so.character_id, COUNT(DISTINCT so.specimen_reference_id) AS count
      FROM workspace_specimen_identifications wi
      JOIN specimen_observations so ON so.specimen_reference_id = wi.specimen_reference_id
      WHERE wi.workspace_id = CAST(? AS UNSIGNED)
        AND so.character_id IN (${definitions.map(() => "CAST(? AS UNSIGNED)").join(", ")})
      GROUP BY so.character_id`, [workspaceId, ...definitions.map(({ id }) => id)]) : [[]],
  ]);
  const observations = new Map(counts.map(({ character_id, count }) => [String(character_id), Number(count)]));
  return {
    characters: characters.map((character) => ({
      ...character, in_workspace: Number(character.in_workspace) === 1,
      observed_specimen_count: observations.get(character.id) ?? 0,
    })),
    regions: regions.map(({ anatomical_region }) => anatomical_region),
    source_workspaces: workspaces.map(serialize),
    pagination: { page, page_size: pageSize, total_characters: Number(total.count) },
  };
}

async function characterUsage(db, id) {
  const count = async (sql) => Number((await db.query(sql, [id]))[0][0].count);
  const [workspaceCount, specimenCount, descriptionCount, keyRows, stateRows] = await Promise.all([
    count("SELECT COUNT(*) AS count FROM workspace_characters WHERE character_id = ?"),
    count("SELECT COUNT(*) AS count FROM specimen_observations WHERE character_id = ?"),
    count("SELECT COUNT(*) AS count FROM character_observations WHERE character_id = ?"),
    db.query(`SELECT COUNT(*) AS count FROM (
      SELECT key_id FROM key_characters WHERE character_id = ?
      UNION SELECT kd.key_id FROM key_descriptions kd
      JOIN character_observations co ON co.description_id = kd.description_id WHERE co.character_id = ?
    ) used_keys`, [id, id]),
    db.query(`SELECT cs.id,
      (SELECT COUNT(*) FROM specimen_observation_states sos WHERE sos.state_id = cs.id) AS specimen_observation_count,
      (SELECT COUNT(*) FROM observation_states os WHERE os.state_id = cs.id) AS description_observation_count
      FROM character_states cs WHERE cs.character_id = ? ORDER BY cs.display_order, cs.name, cs.id`, [id]),
  ]);
  return {
    workspace_count: workspaceCount,
    specimen_observation_count: specimenCount,
    description_observation_count: descriptionCount,
    key_count: Number(keyRows[0][0].count),
    states: stateRows[0].map((state) => ({ id: String(state.id),
      specimen_observation_count: Number(state.specimen_observation_count),
      description_observation_count: Number(state.description_observation_count) })),
  };
}

module.exports = { charactersWithStates, characterUsage, characterTextFilter, characterLibrary };
