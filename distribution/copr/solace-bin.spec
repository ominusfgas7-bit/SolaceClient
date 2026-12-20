%global debug_package %{nil}
%global __strip /bin/true
%global _appname SolaceClient
%global _rpmfile %{_appname}_%{version}_linux_x86_64.rpm

Name:           solace-bin
Version:        2.0.1
Release:        1%{?dist}
Summary:        Next-generation open source Minecraft launcher (prebuilt)

License:        GPL-3.0-only
URL:            https://github.com/ominusfgas7-bit/SolaceClient
Source0:        %{url}/releases/download/solace-%{version}/%{_rpmfile}

ExclusiveArch:  x86_64
BuildRequires:  bsdtar
Requires:       libxdo
Requires:       dbus-libs
Provides:       solace = %{version}-%{release}

%description
SolaceClient is a next-generation open source Minecraft launcher.
This package ships the prebuilt binaries from the upstream release.

%prep
%setup -q -c -T
# Repackages the upstream release rpm; bsdtar reads its cpio payload directly.
bsdtar -xf %{SOURCE0}

%install
mkdir -p %{buildroot}
cp -a usr %{buildroot}/
ln -s solace_app %{buildroot}%{_bindir}/solace

%files
%{_bindir}/solace_app
%{_bindir}/solace
%{_datadir}/applications/*.desktop
%{_datadir}/icons/hicolor/*/apps/*

%changelog
* Wed Sep 09 2026 Solace Mission <ominusfgas7-bit@users.noreply.github.com> - 2.0.1-1
- See upstream release notes.
