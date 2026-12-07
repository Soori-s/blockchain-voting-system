import React, { useState } from 'react';
import { Wallet, CheckCircle, AlertCircle, ExternalLink } from 'lucide-react';
import { isMetaMaskInstalled, friendlyWalletError, shortAddress } from '../../services/metamask';
import { linkMetaMaskWallet } from '../../services/wallet';

/**
 * Shows whether a MetaMask wallet is linked to the voter, and lets the voter link one.
 * Props:
 *   wallet   - { loading, linked, address }
 *   onLinked - called with the new address after a successful link
 */
const WalletCard = ({ wallet, onLinked }) => {
  const [linking, setLinking] = useState(false);
  const [error, setError] = useState(null);
  const installed = isMetaMaskInstalled();

  const handleLink = async () => {
    setLinking(true);
    setError(null);
    try {
      const address = await linkMetaMaskWallet();
      onLinked(address);
    } catch (err) {
      setError(friendlyWalletError(err));
    } finally {
      setLinking(false);
    }
  };

  return (
    <div
      data-testid="wallet-card"
      className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-xl"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-orange-500/10 text-orange-400 border border-orange-500/20 flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">MetaMask Wallet</h3>
            {wallet.loading ? (
              <p className="text-xs text-slate-400 mt-0.5">Checking wallet status...</p>
            ) : wallet.linked ? (
              <p className="text-xs text-slate-400 mt-0.5">
                Linked wallet:{' '}
                <span data-testid="linked-address" className="font-mono text-emerald-300" title={wallet.address}>
                  {shortAddress(wallet.address)}
                </span>
                . Every ballot must be approved with this wallet.
              </p>
            ) : (
              <p className="text-xs text-slate-400 mt-0.5">
                Link your MetaMask wallet once. After that, each ballot needs your MetaMask signature
                before it is sent to the blockchain.
              </p>
            )}
          </div>
        </div>

        {!wallet.loading && wallet.linked && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 self-start md:self-auto">
            <CheckCircle className="w-4 h-4" />
            Wallet Linked
          </span>
        )}

        {!wallet.loading && !wallet.linked && (
          installed ? (
            <button
              type="button"
              data-testid="link-wallet-btn"
              onClick={handleLink}
              disabled={linking}
              className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-400 text-white text-xs font-semibold shadow-md transition flex items-center gap-2 cursor-pointer disabled:opacity-50 self-start md:self-auto"
            >
              {linking ? (
                <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <Wallet className="w-4 h-4" />
              )}
              <span>{linking ? 'Waiting for MetaMask...' : 'Connect & Link MetaMask'}</span>
            </button>
          ) : (
            <a
              href="https://metamask.io/download/"
              target="_blank"
              rel="noreferrer"
              className="px-4 py-2 rounded-xl border border-slate-700 text-slate-200 hover:bg-slate-800 text-xs font-semibold transition flex items-center gap-2 self-start md:self-auto"
            >
              <ExternalLink className="w-4 h-4" />
              Install MetaMask
            </a>
          )
        )}
      </div>

      {error && (
        <div
          data-testid="wallet-error"
          className="mt-3 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-2 text-rose-300 text-xs"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
};

export default WalletCard;
