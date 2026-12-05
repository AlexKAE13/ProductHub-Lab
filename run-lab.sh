#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

if [[ -z "${LAB_JAVA_HOME:-}" ]]; then
    if [[ -x /opt/homebrew/opt/openjdk@21/bin/java ]]; then
        LAB_JAVA_HOME=/opt/homebrew/opt/openjdk@21
    else
        LAB_JAVA_HOME=$(/usr/libexec/java_home -v 21)
    fi
fi

mkdir -p data/tmp
lab_env=(env -i "HOME=$HOME" "PATH=$LAB_JAVA_HOME/bin:$PATH" "JAVA_HOME=$LAB_JAVA_HOME")
"${lab_env[@]}" MAVEN_OPTS=-Djava.io.tmpdir=/tmp \
    ./mvnw -o "-Dmaven.repo.local=$PWD/../maven-cache.nosync" -DskipTests package

exec "${lab_env[@]}" "$LAB_JAVA_HOME/bin/java" "-Djava.io.tmpdir=$PWD/data/tmp" \
    -jar target.nosync/product-hub-lab.jar \
    --spring.config.location=classpath:/ \
    --spring.profiles.active=dev \
    --spring.application.name=product-hub-lab \
    --server.address=127.0.0.1 \
    --server.port=8081 \
    --server.servlet.session.cookie.name=PRODUCT_HUB_LAB_SESSION \
    '--spring.datasource.url=jdbc:h2:file:./data/lab;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH' \
    --producthub.search.dir=./data/index \
    --producthub.files.dir=./data/files \
    --producthub.ldap.enabled=false \
    --producthub.crm.demo=true \
    --producthub.import.on-first-start=false
