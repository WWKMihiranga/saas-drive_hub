#!/usr/bin/env bash
# Starts the Spring jar (MySQL on :3307) and the NestJS build (PostgreSQL on :5433), both with a
# fresh demo seed for today, then runs the parity scenario. Logs go to $LOGS (default /tmp).
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
NEST=$(cd "$HERE/../.." && pwd)
JAVA_JAR=${JAVA_JAR:-$NEST/../legacy/backend/target/drivehub-api-0.1.0-SNAPSHOT.jar}
LOGS=${LOGS:-/tmp}
pkill -f drivehub-api-0.1.0-SNAPSHOT.jar || true
pkill -f "node dist/main.js" || true
sleep 1
(java -Duser.timezone=UTC -jar "$JAVA_JAR" --spring.docker.compose.enabled=false \
  "--spring.datasource.url=jdbc:mysql://localhost:3307/drivehub?connectionTimeZone=UTC&forceConnectionTimeZoneToSession=true" \
  --spring.datasource.username=drivehub_app --spring.datasource.password=drivehub_local --drivehub.seed.reset-on-start=true \
  > "$LOGS/java.log" 2>&1 &)
(cd "$NEST" && PORT=8090 node dist/main.js --drivehub.seed.reset-on-start=true > "$LOGS/nest.log" 2>&1 &)
for _ in $(seq 1 60); do
  curl -sf localhost:8080/api/v1/meta >/dev/null 2>&1 && curl -sf localhost:8090/api/v1/meta >/dev/null 2>&1 && break
  sleep 1
done
node "$HERE/parity.mjs" http://localhost:8080/api/v1 http://localhost:8090/api/v1
