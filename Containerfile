FROM registry.fedoraproject.org/fedora:45
RUN dnf install -y --setopt=install_weak_deps=False \
        gjs libsoup3 glib2-devel lcov zip curl jq \
    && dnf clean all
WORKDIR /src
