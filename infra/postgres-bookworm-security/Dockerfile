FROM scratch AS updates
COPY packages/ /packages/
COPY install.sh packages.tsv /

FROM docker.io/library/postgres:16.16-bookworm@sha256:a49f7438ba03589f9b1ca062f2da82e899b48ea1dc50d2449fa09a70be83ebca
RUN --mount=type=bind,from=updates,target=/updates,ro /bin/sh /updates/install.sh
LABEL io.vivalatax.qualification="bookworm-security-package-candidate"
