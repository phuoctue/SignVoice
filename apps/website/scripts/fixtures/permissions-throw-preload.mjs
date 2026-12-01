Object.defineProperty(globalThis, "navigator", {
	configurable: true,
	value: {
		permissions: {
			query() {
				throw new TypeError("UNSUPPORTED_CAMERA_PERMISSION");
			},
		},
	},
});
