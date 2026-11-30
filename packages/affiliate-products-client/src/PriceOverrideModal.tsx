import type { ProductLink } from '@common/tool-models';
import { css } from '@emotion/react';
import { semanticColors, semanticSpacing } from '@guardian/stand';
import { AlertBanner } from '@guardian/stand/AlertBanner';
import { Button } from '@guardian/stand/Button';
import { DatePicker } from '@guardian/stand/DatePicker';
import { InlineMessage } from '@guardian/stand/InlineMessage';
import { Dialog, Modal } from '@guardian/stand/Modal';
import { Option, Select } from '@guardian/stand/Select';
import { TextInput } from '@guardian/stand/TextInput';
import { Typography } from '@guardian/stand/Typography';
import { parseDate } from '@internationalized/date';
import { useContext, useEffect, useRef, useState } from 'react';
import type { DateValue } from 'react-aria-components';
import { removePriceOverride, setPriceOverride } from './api/manualOverride';
import {
	cleanPrice,
	type Currency,
	currencyOfSymbol,
	currencySymbol,
	currencySymbols,
	isCurrency,
} from './currency';
import { formatDate } from './formatDate';
import { formatPrice } from './formatPrice';
import { PriceEditingContext } from './PriceEditing';
import { wrappingBannerTheme } from './style';

/** The link's current currency, or else the one its base price is written in. */
const defaultCurrency = ({ currency, basePrice }: ProductLink): Currency =>
	isCurrency(currency)
		? currency
		: ((basePrice && currencyOfSymbol(basePrice.currencySymbol)) ?? 'GBP');

const sectionNames: Record<Currency, string> = {
	GBP: 'The Filter UK',
	USD: 'The Filter US',
};

/** Today as a date such as 2026-10-16, in the user's time zone. */
const today = () => new Date().toLocaleDateString('en-CA');

/** The day a manual price is kept until, in the user's time zone, if that's still to come. */
const savedExpiry = ({
	updatedBy,
	expiresAt,
}: ProductLink): DateValue | null =>
	updatedBy === 'manualOverride' &&
	expiresAt !== undefined &&
	expiresAt > Date.now()
		? parseDate(new Date(expiresAt).toLocaleDateString('en-CA'))
		: null;

/** The last moment of a day in the user's time zone, so a price is kept through that day. */
const endOfDay = ({ year, month, day }: DateValue) =>
	new Date(new Date(year, month - 1, day + 1).getTime() - 1);

const fieldsStyles = css`
	display: grid;
	gap: ${semanticSpacing.stackMd};
`;

const priceRowStyles = css`
	display: grid;
	grid-template-columns: 7rem minmax(0, 1fr);
	gap: ${semanticSpacing.stackSm};
	align-items: start;
`;

const summaryStyles = css`
	margin: 0 0 ${semanticSpacing.stackMd};
	padding: ${semanticSpacing.stackSm};
	background-color: ${semanticColors.bg.raisedLevel1};
	overflow-wrap: anywhere;
`;

const removeStyles = css`
	margin-right: auto;
`;

const weakText = { color: semanticColors.text.weak };

// Stand's overlay is sized to the page's body, which here is only as tall as the window,
// so on a scrolled page the dialog was drawn above the view and cut off. Fixed to the
// window instead, it covers whatever is on screen.
const modalTheme = {
	overlay: { position: 'fixed', overflow: 'auto' },
};

// The embed's iframe is as tall as its list, so Stand's centring would squeeze the modal into
// a short list, or put it halfway down a long one. It opens beside the edit button instead, at
// its full height, and the embed grows the iframe to fit it.
const embedModalStyles = (anchorTop = 0) => css`
	position: absolute;
	top: ${Math.max(8, anchorTop - 8)}px;
	translate: -50% 0;
	max-height: none;
`;

/**
 * A form to set a product link's price by hand, or to remove a price set by hand. The
 * price providers leave a manual price as it is until it expires or is removed.
 */
export const PriceOverrideModal = ({
	link,
	productName,
	articleCurrency,
	anchorTop,
	isOpen,
	onOpenChange,
}: {
	link: ProductLink;
	productName?: string;
	/** The currency the article's section is priced in, to warn when another is chosen. */
	articleCurrency?: Currency;
	/** Where the button that opened the modal is, from the top of the window. */
	anchorTop?: number;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
}) => {
	const { onPriceEdit, draftRegion, onModalBottom } =
		useContext(PriceEditingContext);
	const isOverridden = link.updatedBy === 'manualOverride';
	const [currency, setCurrency] = useState<Currency>(defaultCurrency(link));
	const [price, setPrice] = useState(
		link.price !== undefined ? String(link.price) : '',
	);
	// What was taken out of the price as it was typed or pasted, such as "Removed £".
	const [cleaned, setCleaned] = useState<string>();
	const [expiry, setExpiry] = useState<DateValue | null>(savedExpiry(link));

	const changePrice = (text: string) => {
		const { value, removed, currency: typedCurrency } = cleanPrice(text);
		setPrice(value);
		setCleaned(removed);
		if (typedCurrency) {
			setCurrency(typedCurrency);
		}
	};
	const [submitted, setSubmitted] = useState(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string>();

	// Tells the embed where the modal ends while it's open. Stand's Dialog doesn't take a ref,
	// so the modal's box is found from its content.
	const contentRef = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const box = contentRef.current?.closest('[role="dialog"]')?.parentElement;
		if (!onModalBottom || !box) {
			return;
		}
		const observer = new ResizeObserver(() =>
			onModalBottom(box.getBoundingClientRect().bottom),
		);
		observer.observe(box);
		return () => {
			observer.disconnect();
			onModalBottom(undefined);
		};
	}, [onModalBottom]);

	const amount = Number(price.trim());
	const priceError =
		price.trim() === '' || !Number.isFinite(amount) || amount <= 0
			? 'Enter a price above 0, such as 24.99'
			: undefined;
	const expiryError =
		expiry && expiry.toString() < today()
			? 'Choose today or a later date'
			: undefined;

	const finish = (result: { error: string } | undefined) => {
		setSaving(false);
		if (result) {
			setError(result.error);
			return;
		}
		onOpenChange(false);
		onPriceEdit();
	};

	const save = async () => {
		setSubmitted(true);
		if (priceError || expiryError) {
			return;
		}
		setSaving(true);
		setError(undefined);
		finish(
			await setPriceOverride({
				productMerchantUrl: link.url,
				currency,
				price: amount,
				expiryDate: expiry ? endOfDay(expiry).toISOString() : undefined,
				region: draftRegion,
			}).catch(() => ({ error: 'The price couldn’t be saved.' })),
		);
	};

	const remove = async () => {
		setSaving(true);
		setError(undefined);
		finish(
			await removePriceOverride(link.url).catch(() => ({
				error: 'The manual price couldn’t be removed.',
			})),
		);
	};

	return (
		<Modal
			isOpen={isOpen}
			onOpenChange={onOpenChange}
			isDismissable={!saving}
			theme={modalTheme}
			cssOverrides={onModalBottom && embedModalStyles(anchorTop)}
		>
			<Dialog>
				<Dialog.Dismiss ariaLabel="Close" />
				<Dialog.Header element="h2" variant="headingMd">
					{isOverridden ? 'Change manual price' : 'Set price manually'}
				</Dialog.Header>
				<Dialog.Content>
					<div ref={contentRef}>
						<div css={summaryStyles}>
							{productName && (
								<Typography element="div" variant="bodyBoldSm">
									{productName}
								</Typography>
							)}
							<Typography element="div" variant="bodySm">
								{link.retailer ?? link.label}
							</Typography>
							<Typography element="div" variant="bodyXs" theme={weakText}>
								{link.url}
							</Typography>
							<Typography element="div" variant="bodyXs" theme={weakText}>
								In the article:{' '}
								{link.basePrice
									? `${link.basePrice.currencySymbol}${formatPrice(link.basePrice.amount)}`
									: 'no price'}
								{' · '}Current:{' '}
								{link.currency !== undefined && link.price !== undefined
									? `${currencySymbol(link.currency)}${formatPrice(link.price)}${isOverridden ? ', set by hand' : link.updatedBy ? ` by ${link.updatedBy}` : ''}`
									: 'no price'}
								{isOverridden &&
									link.expiresAt !== undefined &&
									`, until ${formatDate(link.expiresAt)}`}
							</Typography>
						</div>
						<div css={fieldsStyles}>
							<div css={priceRowStyles}>
								<Select
									label="Currency"
									selectedKey={currency}
									onSelectionChange={(key) => {
										if (isCurrency(key)) {
											setCurrency(key);
										}
									}}
									fluid
								>
									<Option id="GBP">£ GBP</Option>
									<Option id="USD">$ USD</Option>
								</Select>
								<TextInput
									label="Price"
									value={price}
									onChange={changePrice}
									description={cleaned}
									inputMode="decimal"
									onKeyDown={(event) => {
										if (event.key === 'Enter' && !saving) {
											void save();
										}
									}}
									autoFocus
									error={submitted ? priceError : undefined}
									fluid
								/>
							</div>
							{articleCurrency && currency !== articleCurrency && (
								<AlertBanner
									level="warning"
									showIcon={true}
									icon="warning"
									theme={wrappingBannerTheme}
								>
									This article is in {sectionNames[articleCurrency]}, where
									prices are in {currencySymbols[articleCurrency]}. Check the
									currency before saving.
								</AlertBanner>
							)}
							<DatePicker
								label="Keep until (optional)"
								description="The price providers won’t change this price until then. Leave it empty to keep it until it’s removed."
								value={expiry}
								onChange={setExpiry}
								minValue={parseDate(today())}
								error={submitted ? expiryError : undefined}
							/>
							{error && <InlineMessage level="error">{error}</InlineMessage>}
						</div>
					</div>
				</Dialog.Content>
				<Dialog.Buttons>
					{isOverridden && (
						<Button
							variant="secondary"
							onPress={() => void remove()}
							isDisabled={saving}
							cssOverrides={removeStyles}
						>
							Remove manual price
						</Button>
					)}
					<Button
						variant="tertiary"
						onPress={() => onOpenChange(false)}
						isDisabled={saving}
					>
						Cancel
					</Button>
					<Button onPress={() => void save()} isDisabled={saving}>
						{saving ? 'Saving…' : 'Save price'}
					</Button>
				</Dialog.Buttons>
			</Dialog>
		</Modal>
	);
};
