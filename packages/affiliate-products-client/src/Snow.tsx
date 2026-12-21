import { AlertBanner } from '@guardian/stand/AlertBanner';
import { Button } from '@guardian/stand/Button';
import { Layout } from '@guardian/stand/Layout';
import { useEffect } from 'react';
import type { PressEvent } from 'react-aria-components';

const snowPreferenceKey = 'affiliate-products:snow:enabled';

export const readSnowPreference = () => {
	try {
		return localStorage.getItem(snowPreferenceKey) !== 'false';
	} catch {
		return true;
	}
};

export const writeSnowPreference = (enabled: boolean) => {
	try {
		localStorage.setItem(snowPreferenceKey, String(enabled));
	} catch {
		// The preference still applies until the page is reloaded.
	}
};

export const SnowBanner = ({
	snowEnabled,
	toggleSnow,
}: {
	snowEnabled: boolean;
	toggleSnow: (e: PressEvent) => void;
}) =>
	isChristmasWeek(new Date()) && (
		<Layout.AlertBanner>
			<AlertBanner level="success" showIcon={true}>
				Merry Christmas from the Filter dev team!{' '}
				<Button
					variant="secondary"
					size="xs"
					aria-pressed={snowEnabled}
					onPress={toggleSnow}
				>
					Snow: {snowEnabled ? 'on' : 'off'}
				</Button>
			</AlertBanner>
		</Layout.AlertBanner>
	);

export function isChristmasWeek(date: Date): boolean {
	const christmas = new Date(date.getFullYear(), 11, 25);
	const start = new Date(
		date.getFullYear(),
		11,
		25 - ((christmas.getDay() + 6) % 7),
	);
	const end = new Date(date.getFullYear(), 11, start.getDate() + 7);
	return date >= start && date < end;
}

function startSnow(): () => void {
	const flakeDiameter = 6;
	let width = Math.max(1, window.innerWidth - flakeDiameter);
	let height = Math.max(1, window.innerHeight - flakeDiameter);
	let wind = 0;
	let frame = 0;

	const overlay = document.createElement('div');
	overlay.setAttribute('aria-hidden', 'true');
	Object.assign(overlay.style, {
		position: 'fixed',
		inset: '0',
		overflow: 'hidden',
		pointerEvents: 'none',
		zIndex: '5',
	});
	document.body.appendChild(overlay);

	function createSnowFlake() {
		const x = Math.random() * width;
		const y = Math.random() * height;
		const el = document.createElement('div');
		Object.assign(el.style, {
			width: `${flakeDiameter}px`,
			height: `${flakeDiameter}px`,
			borderRadius: '4px',
			backgroundColor: '#f7f7f7',
			position: 'absolute',
			top: `${-y}px`,
			left: `${x}px`,
			boxShadow: '1px 1px 2px',
		});
		overlay.appendChild(el);
		return { el, x, y };
	}

	const flakes = Array.from({ length: 100 }, createSnowFlake);

	function animate(flake: (typeof flakes)[number]) {
		wind = Math.max(-0.1, Math.min(0.1, wind + Math.random() * 0.001 - 0.0005));
		const newY = flake.y + Math.random() * 2;
		let newX = flake.x + Math.random() - (0.5 + wind);

		if (newX < 0) {
			newX = width;
		} else if (newX > width + flakeDiameter) {
			newX = flakeDiameter;
		}
		if (newY > height) {
			flake.y = -10;
			flake.x = Math.random() * width;
		} else {
			flake.y = newY;
			flake.x = newX;
		}
		flake.el.style.top = `${flake.y}px`;
		flake.el.style.left = `${flake.x}px`;
	}

	function resize() {
		const newWidth = Math.max(1, window.innerWidth - flakeDiameter);
		flakes.forEach((flake) => {
			flake.x = flake.x * (newWidth / width);
		});
		width = newWidth;
		height = Math.max(1, window.innerHeight - flakeDiameter);
	}

	function tick() {
		flakes.forEach(animate);
		frame = requestAnimationFrame(tick);
	}

	window.addEventListener('resize', resize);
	tick();

	return () => {
		cancelAnimationFrame(frame);
		window.removeEventListener('resize', resize);
		overlay.remove();
	};
}

export function Snow({ enabled }: { enabled: boolean }) {
	useEffect(() => {
		const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
		let stopSnow: (() => void) | undefined;
		let timer: ReturnType<typeof setTimeout>;

		function updateSnow() {
			const letItSnow =
				enabled && isChristmasWeek(new Date()) && !reducedMotion.matches;
			if (letItSnow && !stopSnow) {
				stopSnow = startSnow();
			} else if (!letItSnow && stopSnow) {
				stopSnow();
				stopSnow = undefined;
			}
		}

		function scheduleUpdate() {
			updateSnow();
			const now = new Date();
			const midnight = new Date(
				now.getFullYear(),
				now.getMonth(),
				now.getDate() + 1,
			);
			timer = setTimeout(scheduleUpdate, midnight.getTime() - now.getTime());
		}

		reducedMotion.addEventListener('change', updateSnow);
		scheduleUpdate();

		return () => {
			clearTimeout(timer);
			reducedMotion.removeEventListener('change', updateSnow);
			stopSnow?.();
		};
	}, [enabled]);

	return null;
}
