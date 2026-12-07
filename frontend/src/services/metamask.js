// Thin helpers around the MetaMask browser provider (window.ethereum, EIP-1193).
// No extra library is needed: MetaMask injects the provider into every page.

/**
 * Return the MetaMask provider, or null if the extension is not installed.
 * If several wallet extensions are installed, prefer the one that is MetaMask.
 */
export const getProvider = () => {
  const eth = typeof window !== 'undefined' ? window.ethereum : null;
  if (!eth) return null;
  if (Array.isArray(eth.providers)) {
    const mm = eth.providers.find((p) => p.isMetaMask);
    if (mm) return mm;
  }
  return eth;
};

export const isMetaMaskInstalled = () => Boolean(getProvider());

const requireProvider = () => {
  const provider = getProvider();
  if (!provider) {
    const err = new Error('MetaMask is not installed. Install it from https://metamask.io/download/');
    err.code = 'NO_METAMASK';
    throw err;
  }
  return provider;
};

/**
 * Ask MetaMask to connect (opens the connect popup the first time).
 * Resolves with the currently selected account, lower-cased.
 */
export const connectWallet = async () => {
  const provider = requireProvider();
  const accounts = await provider.request({ method: 'eth_requestAccounts' });
  if (!accounts || accounts.length === 0) {
    throw new Error('No MetaMask account available. Unlock MetaMask and try again.');
  }
  return accounts[0].toLowerCase();
};

/**
 * Ask MetaMask to sign a text message (personal_sign / EIP-191).
 * Opens the "Signature request" popup. Costs no gas.
 */
export const signMessage = async (message, address) => {
  const provider = requireProvider();
  return provider.request({
    method: 'personal_sign',
    params: [message, address],
  });
};

/**
 * Subscribe to account switches. Returns an unsubscribe function.
 */
export const onAccountsChanged = (handler) => {
  const provider = getProvider();
  if (!provider || !provider.on) return () => {};
  const wrapped = (accounts) => handler((accounts && accounts[0] ? accounts[0] : '').toLowerCase());
  provider.on('accountsChanged', wrapped);
  return () => provider.removeListener && provider.removeListener('accountsChanged', wrapped);
};

/**
 * Turn raw MetaMask / network errors into messages a voter can understand.
 */
export const friendlyWalletError = (err) => {
  if (err?.code === 'NO_METAMASK') return err.message;
  if (err?.code === 4001 || err?.code === 'ACTION_REJECTED') {
    return 'You rejected the request in MetaMask. Nothing was submitted.';
  }
  if (err?.code === -32002) {
    return 'A MetaMask request is already open. Click the MetaMask icon in your browser to finish it.';
  }
  return err?.response?.data?.error || err?.message || 'Something went wrong with MetaMask.';
};

export const shortAddress = (address) =>
  address ? `${address.slice(0, 6)}...${address.slice(-4)}` : '';
