export const ComposerIcon = () => (
	<svg viewBox="0 0 128 128" fill="currentColor" aria-hidden="true">
		<path d="M12.2 64.8C12.2 16.6 45.2 0 76.8 0c15.3 0 28 2.4 35.6 5.4l1.2 33.4H98l-8-19.2c-3.5-1.5-8.3-3-14.2-3C58.4 16.6 49.6 29 49.6 62c0 38.7 8.4 49.7 27.2 49.7 6 0 11.5-1.8 14.8-3.5l8-20h15l-1.2 33c-8.8 4-20.5 6.8-40 6.8-34.2 0-61.2-17.8-61.2-63.2z" />
	</svg>
);

export const LiveSiteIcon = () => (
	<svg viewBox="0 0 128 128" fill="currentColor" aria-hidden="true">
		<path
			fillRule="evenodd"
			clipRule="evenodd"
			d="M64.0003 0C28.6543 0 0 28.6533 0 64C0 99.3463 28.6543 128 64.0003 128C99.3466 128 128 99.3463 128 64C128 28.6533 99.3466 0 64.0003 0Z"
		/>
		<path
			fillRule="evenodd"
			clipRule="evenodd"
			d="M102.697 67.5072L96.1277 70.4439V100.736C92.4325 104.256 82.9891 109.742 73.9563 111.628V109.427V105.297V69.7838L66.9763 67.3176V65.4882H102.697V67.5072ZM69.9532 17.0521C69.9532 17.0521 69.8182 17.0509 69.7518 17.0509C54.9428 17.0509 46.4707 37.0185 46.8977 63.9525C46.4707 90.9839 54.9428 110.951 69.7518 110.951C69.8182 110.951 69.9532 110.95 69.9532 110.95V113.026C47.7513 114.51 17.4376 97.97 17.8646 64.0497C17.4376 30.0321 47.7513 13.492 69.9532 14.9765V17.0521ZM74.4174 14.8832C83.0997 16.2092 93.0222 21.9113 96.743 25.9595V44.6507H94.6051L74.4174 16.9459V14.8832Z"
			fill="white"
		/>
	</svg>
);

export const OphanIcon = () => (
	<svg viewBox="0 0 128 128" fill="currentColor" aria-hidden="true">
		<path d="M0 19.2v91.6h128V19.2H0zm83 63.6l-21-19-17.3 20.5-13-8.3-9.5 16.8L11 86.5 27.3 58l15 9.5 18.4-22L82 64.8 105 39l9.6 8.7-31.5 35z" />
	</svg>
);

export const SkimlinksIcon = () => (
	<svg viewBox="0 0 28.2 28" fill="currentColor" aria-hidden="true">
		<path d="M24.109 23.34c-1 1.414-2.378 2.52-3.953 3.246a14.1 14.1 0 0 1-6.3 1.344C6.332 27.773.184 21.688.016 14.203-.152 7.066 5.035 1.11 11.859.004c.153-.027.223.18.082.25-2.277 1.16-7.27 5.305 4.235 10.59 10.746 4.968 9.902 9.699 7.933 12.496Z" />
		<path d="M28.086 15.293c.031 0 .043-.012.043-.04.043-.433.07-.882.07-1.343 0-5.82-3.558-10.8-8.621-12.941 0 0-.012 0-.012-.016-.156-.07-.312-.125-.465-.18-2.562-.898-4.008.305-4.008.305-1.015.605-1.21 2.004-.394 2.844.351.363.886.754 1.699 1.105 2.816 1.242 11.113 4.813 11.648 10.211 0 .043.012.055.04.055Z" />
	</svg>
);

// The tool's own favicon, Stand's Favicon with an F, in the colour of the other icons. Like
// the favicon, it falls back to Georgia where Guardian Headline isn't loaded.
export const ToolIcon = () => (
	<svg viewBox="0 0 128 128" fill="currentColor" aria-hidden="true">
		<rect width="128" height="128" rx="12" />
		<text
			x="64"
			y="94"
			fill="white"
			fontFamily="'GH Guardian Headline', Georgia, 'Times New Roman', serif"
			fontSize="88"
			fontWeight="700"
			textAnchor="middle"
		>
			F
		</text>
	</svg>
);
