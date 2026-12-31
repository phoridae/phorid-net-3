"""Persistent, isolated SQL adapter for taxonomy route tests; never used by the API."""
import json
import sqlite3
import sys

# Read only DDL from the authoritative schema; never load production dump data.
# SQLite adapts types/locking and preserves enums, defaults, composite unique
# keys and FK actions. Vouchers use the final schema without a species column.
import re
from pathlib import Path

db_path = Path(__file__).resolve().parents[3] / 'db'
source = (db_path / 'schema/johnhash_phorid_taxonomy.sql').read_text()
# Some schema exports omit CHECK clauses. Include the checks from the precision
# migrations when assembling the in-memory DDL. The export already has the columns.
precision_checks = {}
for migration in (db_path / 'migrations').glob('*-observation-precision.sql'):
    sql = migration.read_text()
    table = re.search(r'ALTER TABLE (?:`\w+`\.)?`(\w+)`', sql).group(1)
    precision_checks[table] = re.findall(r'^\s*ADD (CONSTRAINT `[^\n]+` CHECK [^\n]+)[,;]$', sql, re.MULTILINE)
statements = []
for table, definition in re.findall(r'CREATE TABLE `(\w+)` \(\n([\s\S]*?)\n\)', source):
    alters = '\n'.join(re.findall(r'ALTER TABLE `' + table + r'`\s+([\s\S]*?);', source))
    auto_id = bool(re.search(r'MODIFY `id`[^;]*AUTO_INCREMENT', alters))
    columns = []
    for line in definition.strip().splitlines():
        column = line.strip().rstrip(',')
        if column.startswith('CONSTRAINT '):
            columns.append(column)
            continue
        name = re.match(r'`(\w+)`', column).group(1)
        if table == 'specimen_references' and name == 'species_id':
            continue
        enum = re.search(r"enum\(([^)]+)\)", column)
        column = re.sub(r'enum\([^)]+\)', 'TEXT', column)
        column = re.sub(r'bigint\(\d+\) UNSIGNED', 'INTEGER', column)
        column = re.sub(r'(?<=` )(?:tinyint|int)\b(?:\(\d+\))?(?: UNSIGNED)?', 'INTEGER', column)
        column = re.sub(r'decimal\(\d+,\d+\)', 'NUMERIC', column)
        column = re.sub(r'varchar\(\d+\)|\btimestamp\b', 'TEXT', column)
        column = re.sub(r' CHARACTER SET \w+ COLLATE \w+', '', column)
        # MariaDB's JSON_VALID(NULL) yields NULL, which passes the CHECK.
        column = re.sub(r'CHECK \(json_valid\((`\w+`)\)\)', r'CHECK (\1 IS NULL OR json_valid(\1))', column)
        column = column.replace(' ON UPDATE current_timestamp()', '').replace('current_timestamp()', 'CURRENT_TIMESTAMP')
        if name == 'id' and auto_id:
            column = '`id` INTEGER PRIMARY KEY AUTOINCREMENT'
        if enum:
            column += ' CHECK (`' + name + '` IN (' + enum.group(1) + '))'
        columns.append(column)
    for check in precision_checks.get(table, []):
        constraint = check.split('`')[1]
        if constraint not in definition and constraint not in alters:
            columns.append(check)
    for primary in re.findall(r'ADD PRIMARY KEY (\([^)]+\))', alters):
        if not auto_id:
            columns.append('PRIMARY KEY ' + primary)
    for unique in re.findall(r'ADD UNIQUE KEY `[^`]+` (\([^)]+\))', alters):
        columns.append('UNIQUE ' + unique)
    for foreign in re.findall(r'FOREIGN KEY \([^)]+\) REFERENCES `[^`]+` \([^)]+\)(?: ON DELETE (?:CASCADE|SET NULL))?', alters):
        if table == 'specimen_references' and foreign.startswith('FOREIGN KEY (`species_id`)'):
            continue
        columns.append(foreign)
    statements.append('CREATE TABLE `' + table + '` (' + ',\n'.join(columns) + ');')

# The cache DDL is checked against the configured database before implementation.
# Exercise real token matching/ranking SQL without using a research DB connection.
cache_source = (Path(__file__).resolve().parents[3] / 'gbif_sync_tooling/gbif_tables.sql').read_text()
cache_definition = re.search(r'CREATE TABLE IF NOT EXISTS gbif_occurrence_phoridae \(([\s\S]*?)\n\) ENGINE', cache_source).group(1)
cache_columns = []
for line in cache_definition.splitlines():
    column = line.strip().rstrip(',')
    if not column or column.startswith('INDEX '):
        continue
    column = re.sub(r'BIGINT UNSIGNED', 'INTEGER', column)
    column = column.replace(' ON UPDATE CURRENT_TIMESTAMP', '')
    cache_columns.append(column)
statements.append('CREATE TABLE gbif_occurrence_phoridae (' + ',\n'.join(cache_columns) + ');')

SCHEMA = '\n'.join(statements)
SEED = """
INSERT INTO identification_keys(id,name) VALUES (1,'Fixture key');
INSERT INTO workspaces(id,name) VALUES (1,'Canada'), (2,'USA');
INSERT INTO species(id,genus,specific_epithet) VALUES (1,'Testphora','alpha');
INSERT INTO workspace_species(workspace_id,species_id,display_order) VALUES (1,1,0), (2,1,0);
INSERT INTO characters(id,name,data_type,unit) VALUES (1,'Setae','categorical',NULL), (2,'Length','numeric_range','mm'), (3,'Color','categorical',NULL);
INSERT INTO character_states(id,character_id,name) VALUES (1,1,'Bare'), (2,1,'Setose'), (3,3,'Yellow');
INSERT INTO workspace_characters(workspace_id,character_id,display_order) VALUES (1,1,0), (1,2,1), (2,1,0);
INSERT INTO species_descriptions(id,workspace_id,species_id,sex_scope) VALUES (1,1,1,'female'), (2,2,1,'female');
"""

connection = None
def serialize_row(row):
    # Match mysql2's lossless BIGINT transport across the JSON fixture boundary.
    return {key: str(value) if isinstance(value, int) and abs(value) > 2**53 - 1 else value
            for key, value in dict(row).items()}


for line in sys.stdin:
    try:
        request = json.loads(line)
        action = request['action']
        if action in ('reset', 'reset_empty'):
            if connection:
                connection.close()
            connection = sqlite3.connect(':memory:', isolation_level=None)
            connection.row_factory = sqlite3.Row
            connection.create_function('LOWER', 1, lambda value: str(value).lower() if value is not None else None)
            connection.create_function('CONCAT_WS', -1, lambda sep, *values: sep.join(str(value) for value in values if value is not None))
            connection.create_function('CONCAT', -1, lambda *values: ''.join(str(value) for value in values) if None not in values else None)
            connection.create_function('GET_LOCK', 2, lambda name, timeout: 1)
            connection.create_function('RELEASE_LOCK', 1, lambda name: 1)
            connection.execute('PRAGMA foreign_keys = ON')
            connection.executescript(SCHEMA)
            if action == 'reset':
                connection.executescript(SEED)
            result = None
        elif action in ('begin', 'commit', 'rollback'):
            connection.execute({'begin': 'BEGIN', 'commit': 'COMMIT', 'rollback': 'ROLLBACK'}[action])
            result = None
        else:
            statement = request['sql'].replace(' FOR UPDATE', '').replace('LAST_INSERT_ID()', 'last_insert_rowid()')
            statement = statement.replace(' AS BINARY)', ' AS BLOB)')
            cursor = connection.execute(statement, request.get('params', []))
            result = [serialize_row(row) for row in cursor.fetchall()] if cursor.description else {'affectedRows': cursor.rowcount}
        print(json.dumps({'result': result}), flush=True)
    except Exception as error:
        code = None
        if isinstance(error, sqlite3.IntegrityError):
            if 'UNIQUE' in str(error):
                code = 'ER_DUP_ENTRY'
            elif 'FOREIGN KEY' in str(error):
                code = 'ER_ROW_IS_REFERENCED_2'
        print(json.dumps({'error': str(error), 'code': code}), flush=True)
