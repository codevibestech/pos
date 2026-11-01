-- Runs once for a new Docker data volume. The API never uses postgres.
-- psql quotes the environment value as a literal, not executable SQL.
\getenv app_password POS_DB_PASSWORD
CREATE ROLE pos_app LOGIN PASSWORD :'app_password'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER DATABASE pos_dev OWNER TO pos_app;
