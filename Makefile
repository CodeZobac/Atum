.PHONY: start prepare
start: prepare
	cd web && npm run dev

prepare:
	@for tool in node npm rustup cargo cc; do \
		command -v $$tool >/dev/null || { echo "Missing $$tool: install Node 24 with npm, rustup and a native C toolchain (see README)." >&2; exit 1; }; \
	done
	@node -e 'if (+process.versions.node.split(".")[0] < 24) {console.error("Install Node 24 or newer");process.exit(1)}'
	@rustup toolchain list | grep -q "^1.88.0-" || rustup toolchain install 1.88.0 --no-self-update --profile minimal --target wasm32-unknown-unknown
	@rustup target list --installed | grep -qx wasm32-unknown-unknown || rustup target add wasm32-unknown-unknown
	@cd web && stamp=node_modules/.atum-lock && \
	key="$$(node -p 'process.version + process.platform + process.arch') $$(npm -v) $$(cksum package.json package-lock.json)" && \
	if [ ! -x node_modules/.bin/vite ] || [ ! -x node_modules/.bin/wasm-pack ] || [ ! -f $$stamp ] || [ "$$(cat $$stamp)" != "$$key" ]; then \
		npm ci && printf '%s\n' "$$key" > $$stamp; \
	else echo 'Web dependencies up to date'; fi
	@sh scripts/bindgen.sh
