import { Fragment, useState, type JSX } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { twMerge } from 'tailwind-merge'
import { useTranslation } from '../i18n/i18n'
import type { WalletStatement, WalletStatementKind } from '../../../../shared/withdrawals'

/** Ledger sources a player reads as the same thing share one label. */
type EntryLabel =
  | 'topUp'
  | 'operationReward'
  | 'dailyQuest'
  | 'grant'
  | 'redeemCode'
  | 'voucher'
  | 'gift'
  | 'earnings'
  | 'betStake'
  | 'betWin'
  | 'betRefund'
  | 'skinPurchase'
  | 'stickerPurchase'
  | 'musicKitPurchase'
  | 'casePurchase'
  | 'withdrawal'
  | 'withdrawalRefund'
  | 'other'
const entryLabels: Record<string, EntryLabel> = {
  PAYMENTO_TOP_UP: 'topUp',
  PAYMONGO_TOP_UP: 'topUp',
  POLAR_TOP_UP: 'topUp',
  MANUAL_TOP_UP: 'topUp',
  OPERATION_REWARD: 'operationReward',
  DAILY_QUEST: 'dailyQuest',
  ADMIN_GRANT: 'grant',
  REDEEM_CODE: 'redeemCode',
  ICAFE_VOUCHER: 'voucher',
  SKIN_GIFT: 'gift',
  CONTRIBUTOR_EARNINGS: 'earnings',
  MATCH_BET_PARTNER: 'earnings',
  SKIN_RESALE: 'earnings',
  PAYMONGO_VAT_SHARE: 'earnings',
  PAYMONGO_VAT_REIMBURSEMENT: 'earnings',
  MATCH_BET_STAKE: 'betStake',
  CUSTOM_GAME_BET_STAKE: 'betStake',
  MATCH_BET_WIN: 'betWin',
  CUSTOM_GAME_BET_WIN: 'betWin',
  MATCH_BET_REFUND: 'betRefund',
  CUSTOM_GAME_BET_REFUND: 'betRefund',
  SKIN_PURCHASE: 'skinPurchase',
  STICKER_PURCHASE: 'stickerPurchase',
  MUSIC_KIT_PURCHASE: 'musicKitPurchase',
  CASE_PURCHASE: 'casePurchase',
  WITHDRAWAL_HOLD: 'withdrawal',
  WITHDRAWAL_REFUND: 'withdrawalRefund'
}

const signed = (value: number, format: (value: number) => string): string =>
  value > 0 ? `+${format(value)}` : format(value)

type WithdrawStatementProps = {
  statement: WalletStatement
  className?: string
}

/**
 * Where the wallet's P-Cash came from and how much of it can be withdrawn, in the
 * community's currency. One row per kind; a row opens to show its entries.
 */
export function WithdrawStatement({ statement, className }: WithdrawStatementProps): JSX.Element {
  const { t, language } = useTranslation()
  const [open, setOpen] = useState<readonly WalletStatementKind[]>([])
  const pCash = new Intl.NumberFormat(language)
  const money = new Intl.NumberFormat(language, { style: 'currency', currency: statement.currency })
  const formatPCash = (value: number): string => pCash.format(value)
  const formatMoney = (minor: number): string => money.format(minor / 100)
  const toggle = (kind: WalletStatementKind): void =>
    setOpen((current) =>
      current.includes(kind) ? current.filter((item) => item !== kind) : [...current, kind]
    )
  return (
    <table
      id="withdraw-statement"
      className={twMerge('w-full border border-white/10 text-left text-sm tabular-nums', className)}
    >
      <caption className="pb-2 text-left text-sm font-medium text-neutral-200">
        {t('withdraw.statement.title')}
      </caption>
      <thead>
        <tr className="border-b border-white/10 text-xs text-neutral-400">
          <th scope="col" className="px-3 py-2 font-medium">
            {t('withdraw.statement.source')}
          </th>
          <th scope="col" className="px-3 py-2 text-right font-medium">
            P-Cash
          </th>
          <th scope="col" className="px-3 py-2 text-right font-medium">
            {t('withdraw.canWithdraw')}
          </th>
        </tr>
      </thead>
      <tbody>
        {statement.groups.map((group) => {
          const expanded = open.includes(group.kind)
          const expandable = group.entries.length > 0
          const label = t(`withdraw.statement.kind.${group.kind}`)
          return (
            <Fragment key={group.kind}>
              <tr className="border-b border-white/10">
                <th scope="row" className="px-1 py-1 font-medium text-neutral-200">
                  {expandable ? (
                    <button
                      type="button"
                      className="flex min-h-9 w-full items-center gap-1 rounded-none px-2 text-left hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400/70"
                      aria-expanded={expanded}
                      title={t(expanded ? 'withdraw.statement.hide' : 'withdraw.statement.show')}
                      onClick={() => toggle(group.kind)}
                    >
                      {expanded ? (
                        <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
                      )}
                      <span>{label}</span>
                      <span className="text-xs font-normal text-neutral-400">
                        ({pCash.format(group.count)})
                      </span>
                    </button>
                  ) : (
                    <span className="flex min-h-9 items-center px-2 pl-7">{label}</span>
                  )}
                </th>
                <td className="px-3 py-2 text-right whitespace-nowrap text-neutral-200">
                  {signed(group.pCash, formatPCash)}
                </td>
                <td
                  className={twMerge(
                    'px-3 py-2 text-right whitespace-nowrap',
                    group.valueMinor > 0 ? 'text-emerald-200' : 'text-neutral-400'
                  )}
                >
                  {signed(group.valueMinor, formatMoney)}
                </td>
              </tr>
              {expanded &&
                group.entries.map((entry, index) => (
                  <tr
                    key={`${entry.at}-${index}`}
                    className="border-b border-white/5 bg-white/[0.03] text-xs text-neutral-400"
                  >
                    <th scope="row" className="py-1.5 pr-3 pl-8 font-normal">
                      <span className="block text-neutral-300">
                        {t(`withdraw.statement.entry.${entryLabels[entry.source] ?? 'other'}`)}
                      </span>
                      <span className="block">{new Date(entry.at).toLocaleString(language)}</span>
                    </th>
                    <td className="px-3 py-1.5 text-right whitespace-nowrap">
                      {signed(entry.pCash, formatPCash)}
                    </td>
                    <td className="px-3 py-1.5 text-right whitespace-nowrap">
                      {signed(entry.valueMinor, formatMoney)}
                    </td>
                  </tr>
                ))}
            </Fragment>
          )
        })}
      </tbody>
      <tfoot>
        <tr className="font-semibold">
          <th scope="row" className="px-3 py-2 text-neutral-200">
            {t('withdraw.totalBalance')}
          </th>
          <td className="px-3 py-2 text-right whitespace-nowrap text-neutral-200">
            {formatPCash(statement.balancePCash)}
          </td>
          <td className="px-3 py-2 text-right whitespace-nowrap text-emerald-200">
            <span className="block">{formatMoney(statement.withdrawableMinor)}</span>
            <span className="block text-xs font-normal">
              {formatPCash(statement.withdrawablePCash)} P-Cash
            </span>
          </td>
        </tr>
      </tfoot>
    </table>
  )
}
