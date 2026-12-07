import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import {
  Vote,
  CheckCircle,
  ShieldAlert,
  Clock,
  ExternalLink,
  Copy,
  Check,
  User,
  Hash,
  AlertCircle,
  Lock,
  Wallet,
} from 'lucide-react';
import WalletCard from './WalletCard';
import { fetchWalletStatus, requestBallotApproval } from '../../services/wallet';
import { friendlyWalletError, shortAddress } from '../../services/metamask';

const VoterDashboard = () => {
  const { user } = useAuth();
  const [elections, setElections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Voting Modal State
  const [selectedElection, setSelectedElection] = useState(null);
  const [selectedCandidate, setSelectedCandidate] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [voteReceipt, setVoteReceipt] = useState(null);
  const [copiedHash, setCopiedHash] = useState(false);

  // MetaMask state
  const [wallet, setWallet] = useState({ loading: true, linked: false, address: null });
  const [voteStep, setVoteStep] = useState(null); // null | 'signing' | 'submitting'

  const loadWallet = async () => {
    try {
      const status = await fetchWalletStatus();
      setWallet({ loading: false, linked: status.linked, address: status.address });
    } catch {
      setWallet({ loading: false, linked: false, address: null });
    }
  };

  const fetchElections = async () => {
    try {
      setLoading(true);
      const res = await api.get('/voting/elections');
      if (res.data.success) {
        setElections(res.data.elections);
      }
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Failed to load elections.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchElections();
    loadWallet();
  }, []);

  const handleOpenVoteModal = (election, candidate) => {
    setSelectedElection(election);
    setSelectedCandidate(candidate);
    setVoteReceipt(null);
    setError(null);
  };

  const handleConfirmVote = async () => {
    if (!selectedElection || !selectedCandidate) return;

    setSubmitting(true);
    setError(null);

    try {
      // Step 1: MetaMask approval (popup asks the voter to sign this exact ballot)
      setVoteStep('signing');
      const approval = await requestBallotApproval(selectedElection._id, selectedCandidate._id);

      // Step 2: send the ballot + signature to the backend, which verifies it and votes on-chain
      setVoteStep('submitting');
      const res = await api.post('/voting/vote', {
        electionId: selectedElection._id,
        candidateId: selectedCandidate._id,
        approval,
      });

      if (res.data.success) {
        setVoteReceipt(res.data);
        // Refresh elections list so UI reflects "hasVoted" state
        fetchElections();
      }
    } catch (err) {
      setError(friendlyWalletError(err));
    } finally {
      setSubmitting(false);
      setVoteStep(null);
    }
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    setCopiedHash(true);
    setTimeout(() => setCopiedHash(false), 2000);
  };

  return (
    <div className="space-y-8">
      {/* Voter Profile & Blockchain Eligibility Card */}
      <div className="bg-gradient-to-r from-slate-900 to-indigo-950/40 border border-slate-800 rounded-2xl p-6 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <span className="text-xs font-semibold text-indigo-400 uppercase tracking-wider">
              Voter Enclave Profile
            </span>
            <h2 className="text-2xl font-bold text-white tracking-tight mt-0.5">
              Welcome, {user?.voter?.full_name || user?.username}
            </h2>
            <p className="text-xs text-slate-400 mt-1 flex items-center gap-1.5 font-mono">
              <Hash className="w-3.5 h-3.5 text-slate-500" />
              Voter Hash:{' '}
              <span className="text-slate-300">
                {user?.voter?.national_id_hash
                  ? `${user.voter.national_id_hash.slice(0, 18)}...${user.voter.national_id_hash.slice(-8)}`
                  : 'Pending generation'}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <CheckCircle className="w-4 h-4" />
              Eligible to Vote
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
              <Lock className="w-4 h-4" />
              One-Voter-One-Vote Active
            </span>
          </div>
        </div>
      </div>

      {/* MetaMask wallet link / status */}
      <WalletCard
        wallet={wallet}
        onLinked={(address) => setWallet({ loading: false, linked: true, address })}
      />

      {/* Global Error Banner */}
      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-3 text-rose-300 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-rose-400" />
          <div>
            <p className="font-semibold">Transaction Notice</p>
            <p className="text-xs mt-0.5 text-rose-300/90">{error}</p>
          </div>
        </div>
      )}

      {/* Elections Feed */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-lg font-bold text-white tracking-tight">Active & Upcoming Elections</h3>
            <p className="text-xs text-slate-400">
              Review ballot candidates and submit your tamper-proof vote directly to the blockchain
            </p>
          </div>
          <button
            onClick={fetchElections}
            className="text-xs font-medium text-indigo-400 hover:text-indigo-300 transition cursor-pointer"
          >
            Refresh Ballots
          </button>
        </div>

        {loading ? (
          <div className="p-12 text-center text-slate-500">
            <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm">Fetching ballots from Ganache network...</p>
          </div>
        ) : elections.length === 0 ? (
          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-12 text-center">
            <Vote className="w-12 h-12 text-slate-600 mx-auto mb-3" />
            <h4 className="text-base font-semibold text-white">No active elections found</h4>
            <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
              There are currently no elections open for voting. Check back when an election is launched.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {elections.map((election) => (
              <div
                key={election._id}
                className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6"
              >
                {/* Election Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span
                        className={`text-[10px] uppercase font-bold tracking-wider px-2.5 py-0.5 rounded-full border ${
                          election.status === 'ACTIVE'
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                            : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                        }`}
                      >
                        {election.status}
                      </span>
                      <span className="text-xs text-slate-500 font-mono">
                        {election.election_id}
                      </span>
                    </div>
                    <h4 className="text-xl font-bold text-white tracking-tight">
                      {election.title}
                    </h4>
                    {election.description && (
                      <p className="text-xs text-slate-400 mt-0.5">{election.description}</p>
                    )}
                  </div>

                  {/* Already Voted Status or Time */}
                  <div className="sm:text-right">
                    {election.hasVoted ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                        <CheckCircle className="w-4 h-4" />
                        Ballot Recorded on Chain
                      </span>
                    ) : (
                      <div className="flex items-center gap-1.5 text-xs text-slate-400">
                        <Clock className="w-3.5 h-3.5 text-indigo-400" />
                        <span>
                          Closes:{' '}
                          {new Date(election.end_time).toLocaleDateString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* If Voter Already Voted: Prominent Blockchain Tx Hash Banner */}
                {election.hasVoted && election.voteRecord && (
                  <div className="p-4 rounded-xl bg-slate-950/80 border border-emerald-500/30 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-emerald-400">
                          ✓ Blockchain Proof Verified
                        </span>
                        <span className="text-[11px] text-slate-400 font-mono">
                          Block #{election.voteRecord.blockNumber}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 font-mono break-all flex items-center gap-2">
                        Tx: {election.voteRecord.transactionHash}
                      </p>
                    </div>
                    <button
                      onClick={() => copyToClipboard(election.voteRecord.transactionHash)}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium flex items-center gap-1.5 transition self-start md:self-auto cursor-pointer"
                    >
                      {copiedHash ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Hash</span>
                        </>
                      )}
                    </button>
                  </div>
                )}

                {/* Candidates Roster */}
                <div>
                  <h5 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
                    Candidates on Ballot
                  </h5>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {election.candidates.map((candidate) => (
                      <div
                        key={candidate._id}
                        className={`rounded-xl p-4 border transition flex flex-col justify-between ${
                          election.hasVoted
                            ? 'bg-slate-950/40 border-slate-800/60 opacity-80'
                            : 'bg-slate-950/70 border-slate-800 hover:border-indigo-500/50 shadow-md'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                              {candidate.party}
                            </span>
                            <span className="text-[11px] text-slate-500 font-mono">
                              ID #{candidate.candidate_id_on_chain}
                            </span>
                          </div>
                          <h6 className="text-base font-bold text-white">{candidate.name}</h6>
                          {candidate.biography && (
                            <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                              {candidate.biography}
                            </p>
                          )}
                        </div>

                        <div className="mt-4 pt-3 border-t border-slate-800/80">
                          {election.hasVoted ? (
                            <button
                              disabled
                              className="w-full py-2 px-3 rounded-lg text-xs font-medium text-slate-500 bg-slate-900 border border-slate-800 cursor-not-allowed text-center"
                            >
                              Ballot Already Cast
                            </button>
                          ) : (
                            <button
                              onClick={() => handleOpenVoteModal(election, candidate)}
                              disabled={election.status !== 'ACTIVE'}
                              className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 shadow-md shadow-indigo-500/20 transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              <Vote className="w-3.5 h-3.5" />
                              <span>Vote for {candidate.name.split(' ')[0]}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Confirmation & Tx Hash Modal */}
      {selectedElection && selectedCandidate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-700 rounded-2xl p-6 shadow-2xl relative">
            {!voteReceipt ? (
              // Ballot Confirmation Step
              <div>
                <div className="text-center mb-5">
                  <div className="w-12 h-12 rounded-xl bg-indigo-500/10 text-indigo-400 flex items-center justify-center mx-auto mb-3 border border-indigo-500/20">
                    <Vote className="w-6 h-6" />
                  </div>
                  <h3 className="text-xl font-bold text-white">Confirm Your Ballot</h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Your choice will be submitted anonymously to the Ethereum smart contract
                  </p>
                </div>

                <div className="bg-slate-950 rounded-xl p-4 border border-slate-800 space-y-3 mb-6">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-400">Election:</span>
                    <span className="font-semibold text-white">{selectedElection.title}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-400">Candidate Choice:</span>
                    <span className="font-bold text-indigo-400 text-sm">
                      {selectedCandidate.name} ({selectedCandidate.party})
                    </span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-400">On-Chain Candidate ID:</span>
                    <span className="font-mono text-slate-300">
                      #{selectedCandidate.candidate_id_on_chain}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs border-t border-slate-800/80 pt-2">
                    <span className="text-slate-400">Smart Contract:</span>
                    <span className="text-slate-400 font-mono">Voting.sol (Ganache)</span>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-orange-500/10 border border-orange-500/20 text-orange-200 text-xs flex items-start gap-2 mb-4">
                  <Wallet className="w-4 h-4 shrink-0 mt-0.5 text-orange-400" />
                  <span data-testid="approval-hint">
                    {wallet.linked
                      ? `MetaMask will ask you to sign this ballot with ${shortAddress(wallet.address)}. Signing is free and sends no funds.`
                      : 'Link your MetaMask wallet (top of this page) before you can approve a ballot.'}
                  </span>
                </div>

                {error && (
                  <div
                    data-testid="vote-error"
                    className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2 mb-4"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs flex items-start gap-2 mb-6">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                  <span>
                    Warning: Smart contract transactions are irreversible. Once confirmed, this ballot
                    cannot be altered or re-cast.
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedElection(null);
                      setSelectedCandidate(null);
                    }}
                    disabled={submitting}
                    className="flex-1 py-2.5 px-4 rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800 text-xs font-semibold transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    data-testid="confirm-vote-btn"
                    onClick={handleConfirmVote}
                    disabled={submitting || !wallet.linked}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-semibold shadow-lg shadow-indigo-500/25 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {submitting ? (
                      <>
                        <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>
                          {voteStep === 'signing'
                            ? 'Approve in MetaMask...'
                            : 'Submitting to blockchain...'}
                        </span>
                      </>
                    ) : (
                      <span>Approve with MetaMask & Cast Ballot</span>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              // Vote Success & Explicit Tx Hash Display Step
              <div className="text-center">
                <div className="w-14 h-14 rounded-full bg-emerald-500/10 text-emerald-400 flex items-center justify-center mx-auto mb-4 border border-emerald-500/20">
                  <CheckCircle className="w-8 h-8" />
                </div>
                <h3 className="text-2xl font-extrabold text-white tracking-tight">
                  Ballot Confirmed On Blockchain!
                </h3>
                <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                  Your vote has been mined into Ganache block #{voteReceipt.blockNumber}. Below is your immutable transaction receipt.
                </p>

                {/* Explicit Blockchain Tx Hash Box */}
                <div className="mt-6 p-4 rounded-xl bg-slate-950 border border-slate-800 text-left space-y-3">
                  <div>
                    <label className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                      Ganache Transaction Hash (TxHash)
                    </label>
                    <div className="mt-1 flex items-center justify-between p-2.5 rounded-lg bg-slate-900 border border-slate-800 font-mono text-xs text-indigo-300 break-all gap-2">
                      <span>{voteReceipt.transactionHash}</span>
                      <button
                        onClick={() => copyToClipboard(voteReceipt.transactionHash)}
                        className="shrink-0 p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition cursor-pointer"
                        title="Copy Transaction Hash"
                      >
                        {copiedHash ? (
                          <Check className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs pt-1">
                    <div>
                      <span className="text-slate-400">Block Number:</span>
                      <p className="font-mono font-bold text-white mt-0.5">
                        #{voteReceipt.blockNumber}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">Gas Consumed:</span>
                      <p className="font-mono text-slate-300 mt-0.5">
                        {voteReceipt.gasUsed} gas
                      </p>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedElection(null);
                    setSelectedCandidate(null);
                    setVoteReceipt(null);
                  }}
                  className="w-full mt-6 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md transition cursor-pointer"
                >
                  Return to Ballot Overview
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default VoterDashboard;
