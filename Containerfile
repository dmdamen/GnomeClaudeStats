FROM registry.fedoraproject.org/fedora:45
RUN dnf install -y --setopt=install_weak_deps=False \
        gjs libsoup3 glib2-devel lcov zip curl jq git-core nodejs npm procps-ng \
    && dnf clean all
# Lint (ESLint, GNOME Shell style) and mutation testing (Stryker). /node_modules links to them so
# /src/eslint.config.mjs resolves its imports without a node_modules folder in the checkout.
WORKDIR /opt/js
RUN npm install --no-fund --no-audit \
        eslint@9 @eslint/js@9 @stylistic/eslint-plugin@4 globals@16 @stryker-mutator/core@9 \
    && npm cache clean --force && ln -s /opt/js/node_modules /node_modules
WORKDIR /src
