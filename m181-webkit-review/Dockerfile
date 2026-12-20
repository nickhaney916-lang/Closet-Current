FROM docker.io/library/debian@sha256:110eb7328fd5fe79e6ffe98b9049db1d444f645f6978f5b3575aefdf998d4dea
COPY debs/ /opt/debs/
RUN set -eu; \
    LC_ALL=C dpkg-query -W -f='${Package}\t${Version}\n' | LC_ALL=C sort >/tmp/base-packages; \
    printf '#!/bin/sh\nexit 101\n' >/usr/sbin/policy-rc.d; chmod 0755 /usr/sbin/policy-rc.d; \
    mkdir /tmp/m181-empty-sources; \
    DEBIAN_FRONTEND=noninteractive apt-get -y -o Dir::Etc::sourcelist=/dev/null -o Dir::Etc::sourceparts=/tmp/m181-empty-sources --no-install-recommends --no-remove install /opt/debs/*.deb; \
    test -z "$(dpkg --audit)"; \
    LC_ALL=C dpkg-query -W -f='${Package}\t${Version}\n' | LC_ALL=C sort >/tmp/after-packages; \
    test -z "$(comm -23 /tmp/base-packages /tmp/after-packages)"; \
    test "$(comm -13 /tmp/base-packages /tmp/after-packages | wc -l)" -eq 377; \
    rm -rf /tmp/m181-empty-sources /opt/debs /tmp/base-packages /tmp/after-packages
COPY node/node /usr/local/bin/node
COPY payload/ /opt/m181/
COPY browsers/ /opt/browsers/
COPY entrypoint.sh /opt/entrypoint.sh
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/browsers
ENV LC_ALL=C
USER 1000:1000
ENTRYPOINT ["/bin/bash","/opt/entrypoint.sh"]
