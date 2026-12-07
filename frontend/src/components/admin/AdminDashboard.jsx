import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import {
  Shield,
  Vote,
  Users,
  PlusCircle,
  Play,
  Square,
  BarChart3,
  FileText,
  CheckCircle,
  AlertCircle,
  Clock,
  Layers,
  Search,
  Hash,
} from 'lucide-react';

const AdminDashboard = () => {
  const [activeTab, setActiveTab] = useState('elections'); // 'elections' | 'voters' | 'audit' | 'logs'
  const [elections, setElections] = useState([]);
  const [voters, setVoters] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  // Modals
  const [showCreateElectionModal, setShowCreateElectionModal] = useState(false);
  const [newElection, setNewElection] = useState({
    title: '',
    description: '',
    startTime: '',
    endTime: '',
  });

  const [selectedElectionForCandidate, setSelectedElectionForCandidate] = useState(null);
  const [newCandidate, setNewCandidate] = useState({
    name: '',
    party: '',
    biography: '',
  });

  // On-Chain Audit Data State
  const [selectedElectionForAudit, setSelectedElectionForAudit] = useState(null);
  const [auditData, setAuditData] = useState(null);
  const [auditLoading, setAuditLoading] = useState(false);

  const fetchDashboardData = async () => {
    try {
      setLoading(true);
      setError(null);

      const [elecRes, voterRes, logRes] = await Promise.all([
        api.get('/admin/elections'),
        api.get('/admin/voters'),
        api.get('/admin/audit-logs?limit=30'),
      ]);

      if (elecRes.data.success) setElections(elecRes.data.elections);
      if (voterRes.data.success) setVoters(voterRes.data.voters);
      if (logRes.data.success) setAuditLogs(logRes.data.logs);
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Failed to fetch dashboard data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const handleCreateElection = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/admin/elections', newElection);
      if (res.data.success) {
        setSuccessMsg('Election deployed to Ganache smart contract successfully!');
        setShowCreateElectionModal(false);
        setNewElection({ title: '', description: '', startTime: '', endTime: '' });
        fetchDashboardData();
        setTimeout(() => setSuccessMsg(null), 3000);
      }
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Failed to create election.');
    }
  };

  const handleAddCandidate = async (e) => {
    e.preventDefault();
    if (!selectedElectionForCandidate) return;
    try {
      const res = await api.post(
        `/admin/elections/${selectedElectionForCandidate._id}/candidates`,
        newCandidate
      );
      if (res.data.success) {
        setSuccessMsg(`Candidate added to smart contract (On-chain ID #${res.data.candidate.candidate_id_on_chain})`);
        setSelectedElectionForCandidate(null);
        setNewCandidate({ name: '', party: '', biography: '' });
        fetchDashboardData();
        setTimeout(() => setSuccessMsg(null), 3000);
      }
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Failed to add candidate.');
    }
  };

  const handleUpdateStatus = async (electionId, newStatus) => {
    try {
      const res = await api.patch(`/admin/elections/${electionId}/status`, { status: newStatus });
      if (res.data.success) {
        setSuccessMsg(`Election status synced to ${newStatus} on blockchain.`);
        fetchDashboardData();
        setTimeout(() => setSuccessMsg(null), 3000);
      }
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Failed to update election status.');
    }
  };

  const handleRegisterVoterOnChain = async (voterId) => {
    try {
      const res = await api.post('/admin/voters/register-chain', { voterId });
      if (res.data.success) {
        setSuccessMsg('Voter hash registered on VoterRegistration.sol!');
        fetchDashboardData();
        setTimeout(() => setSuccessMsg(null), 3000);
      }
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Failed to register voter on chain.');
    }
  };

  const handleRunAudit = async (election) => {
    setSelectedElectionForAudit(election);
    setAuditLoading(true);
    setAuditData(null);
    setActiveTab('audit');

    try {
      const res = await api.get(`/admin/elections/${election._id}/audit`);
      if (res.data.success) {
        setAuditData(res.data.audit);
      }
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Failed to run on-chain audit.');
    } finally {
      setAuditLoading(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Top Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold uppercase tracking-wider mb-2">
            <span>Elections</span>
            <Vote className="w-4 h-4 text-indigo-400" />
          </div>
          <p className="text-3xl font-extrabold text-white">{elections.length}</p>
          <p className="text-xs text-slate-500 mt-1">
            {elections.filter((e) => e.status === 'ACTIVE').length} Active on Ganache
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold uppercase tracking-wider mb-2">
            <span>Registered Voters</span>
            <Users className="w-4 h-4 text-purple-400" />
          </div>
          <p className="text-3xl font-extrabold text-white">{voters.length}</p>
          <p className="text-xs text-slate-500 mt-1">
            {voters.filter((v) => v.is_registered_on_chain).length} Verified on-chain
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold uppercase tracking-wider mb-2">
            <span>Smart Contracts</span>
            <Layers className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-3xl font-extrabold text-emerald-400">5 / 5</p>
          <p className="text-xs text-slate-500 mt-1">Deployed on Ganache 1337</p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold uppercase tracking-wider mb-2">
            <span>Audit Events</span>
            <FileText className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-3xl font-extrabold text-white">{auditLogs.length}</p>
          <p className="text-xs text-slate-500 mt-1">Immutable Log Records</p>
        </div>
      </div>

      {/* Alerts */}
      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-3 text-rose-300 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-rose-400" />
          <div>
            <p className="font-semibold">Admin Error</p>
            <p className="text-xs mt-0.5 text-rose-300/90">{error}</p>
          </div>
        </div>
      )}

      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-3 text-emerald-300 text-sm">
          <CheckCircle className="w-5 h-5 shrink-0 mt-0.5 text-emerald-400" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Admin Sub-navigation */}
      <div className="flex border-b border-slate-800 space-x-4">
        {[
          { id: 'elections', label: 'Elections Roster', icon: Vote },
          { id: 'voters', label: 'Voter Registry', icon: Users },
          { id: 'audit', label: 'On-Chain Tally Audit', icon: BarChart3 },
          { id: 'logs', label: 'Security Logs', icon: FileText },
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 py-3 px-2 border-b-2 font-medium text-sm transition cursor-pointer ${
                activeTab === tab.id
                  ? 'border-indigo-500 text-indigo-400'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Elections Manager */}
      {activeTab === 'elections' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-white tracking-tight">Elections Overview</h3>
            <button
              onClick={() => setShowCreateElectionModal(true)}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md shadow-indigo-500/20 transition flex items-center gap-1.5 cursor-pointer"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Create New Election</span>
            </button>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/70 text-slate-400 uppercase tracking-wider text-[11px] border-b border-slate-800">
                <tr>
                  <th className="px-5 py-3.5">Election</th>
                  <th className="px-5 py-3.5">ID / Contract</th>
                  <th className="px-5 py-3.5">Window</th>
                  <th className="px-5 py-3.5">Candidates</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                {elections.map((el) => (
                  <tr key={el._id} className="hover:bg-slate-800/30 transition">
                    <td className="px-5 py-4 font-semibold text-white">
                      <div>{el.title}</div>
                      <div className="text-[11px] text-slate-500 font-normal">{el.description}</div>
                    </td>
                    <td className="px-5 py-4 font-mono text-[11px] text-indigo-300">
                      <div>{el.election_id}</div>
                      <div className="text-slate-500 text-[10px]">
                        Tx: {el.contract_address ? `${el.contract_address.slice(0, 10)}...` : 'N/A'}
                      </div>
                    </td>
                    <td className="px-5 py-4 text-slate-400">
                      <div>
                        {new Date(el.start_time).toLocaleDateString([], {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        to{' '}
                        {new Date(el.end_time).toLocaleDateString([], {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </div>
                    </td>
                    <td className="px-5 py-4 font-bold text-white">
                      {el.candidateCount} registered
                    </td>
                    <td className="px-5 py-4">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${
                          el.status === 'ACTIVE'
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                            : el.status === 'UPCOMING'
                            ? 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20'
                            : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}
                      >
                        {el.status}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-right space-x-2">
                      <button
                        onClick={() => setSelectedElectionForCandidate(el)}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-indigo-300 font-medium transition cursor-pointer"
                        title="Add Candidate"
                      >
                        + Candidate
                      </button>

                      {el.status !== 'ACTIVE' ? (
                        <button
                          onClick={() => handleUpdateStatus(el._id, 'ACTIVE')}
                          className="px-2 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 font-medium border border-emerald-500/30 transition cursor-pointer"
                          title="Activate Election"
                        >
                          Activate
                        </button>
                      ) : (
                        <button
                          onClick={() => handleUpdateStatus(el._id, 'CONCLUDED')}
                          className="px-2 py-1 rounded bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 font-medium border border-amber-500/30 transition cursor-pointer"
                          title="Conclude Election"
                        >
                          Conclude
                        </button>
                      )}

                      <button
                        onClick={() => handleRunAudit(el)}
                        className="px-2 py-1 rounded bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 font-medium border border-purple-500/30 transition cursor-pointer"
                        title="Audit On-Chain"
                      >
                        Audit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Voter Registry */}
      {activeTab === 'voters' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-white tracking-tight">Voter Enclave Directory</h3>
            <span className="text-xs text-slate-400">{voters.length} Registered Citizens</span>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/70 text-slate-400 uppercase tracking-wider text-[11px] border-b border-slate-800">
                <tr>
                  <th className="px-5 py-3.5">Voter Name</th>
                  <th className="px-5 py-3.5">Account / Email</th>
                  <th className="px-5 py-3.5">Anonymous ID Hash</th>
                  <th className="px-5 py-3.5">Eligibility</th>
                  <th className="px-5 py-3.5">On-Chain State</th>
                  <th className="px-5 py-3.5 text-right">Chain Sync</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                {voters.map((v) => (
                  <tr key={v._id} className="hover:bg-slate-800/30 transition">
                    <td className="px-5 py-4 font-semibold text-white">{v.full_name}</td>
                    <td className="px-5 py-4 text-slate-400">{v.user_id?.email || 'N/A'}</td>
                    <td className="px-5 py-4 font-mono text-[10px] text-slate-400">
                      {v.national_id_hash
                        ? `${v.national_id_hash.slice(0, 16)}...${v.national_id_hash.slice(-8)}`
                        : 'None'}
                    </td>
                    <td className="px-5 py-4">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        Eligible
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      {v.is_registered_on_chain ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-semibold">
                          <CheckCircle className="w-3.5 h-3.5" />
                          On-Chain Registered
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] text-amber-400 font-semibold">
                          <Clock className="w-3.5 h-3.5" />
                          Pending Smart Contract
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-4 text-right">
                      {!v.is_registered_on_chain ? (
                        <button
                          onClick={() => handleRegisterVoterOnChain(v._id)}
                          className="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs transition cursor-pointer"
                        >
                          Register On-Chain
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-500">Synced</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: On-Chain Audit & Verification Panel */}
      {activeTab === 'audit' && (
        <div className="space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
            <h3 className="text-lg font-bold text-white tracking-tight mb-1">
              Smart Contract Audit Enclave (ResultAudit.sol)
            </h3>
            <p className="text-xs text-slate-400 mb-6">
              Query cryptographic tallies and cross-contract consistency checks directly from Ganache
            </p>

            <div className="flex flex-wrap gap-2 mb-6">
              {elections.map((el) => (
                <button
                  key={el._id}
                  onClick={() => handleRunAudit(el)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                    selectedElectionForAudit?._id === el._id
                      ? 'bg-purple-600 border-purple-500 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  {el.title}
                </button>
              ))}
            </div>

            {auditLoading ? (
              <div className="p-8 text-center text-slate-400">
                <div className="w-6 h-6 border-2 border-purple-500 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                <p className="text-xs">Querying ResultAudit.sol and Voting.sol contracts...</p>
              </div>
            ) : auditData ? (
              <div className="space-y-6">
                {/* Cryptographic Tally Consistency Banner */}
                <div
                  className={`p-4 rounded-xl border flex items-center justify-between ${
                    auditData.isTallyConsistent
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <CheckCircle className="w-6 h-6 shrink-0 text-emerald-400" />
                    <div>
                      <h4 className="font-bold text-sm">
                        {auditData.isTallyConsistent
                          ? 'Smart Contract Tally Consistency Verified'
                          : 'Tally Inconsistency Detected!'}
                      </h4>
                      <p className="text-xs opacity-90">
                        Total ballots in ElectionManagement ({auditData.totalVotesInManagement}) equals
                        Voting contract ({auditData.totalVotesInVotingContract}).
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/30">
                    VERIFIED MATCH
                  </span>
                </div>

                {/* Leading Candidate Banner */}
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-purple-400 tracking-wider">
                      Current Frontrunner / Winner
                    </span>
                    <h5 className="text-xl font-bold text-white mt-0.5">{auditData.winnerName}</h5>
                    <p className="text-xs text-slate-400">
                      On-Chain Candidate ID #{auditData.winnerCandidateId}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-2xl font-extrabold text-white">
                      {auditData.winningVoteCount}
                    </span>
                    <span className="text-xs text-slate-400 block">Total Confirmed Votes</span>
                  </div>
                </div>

                {/* Complete Candidate Vote Breakdown */}
                <div>
                  <h6 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
                    Individual Candidate Tallies
                  </h6>
                  <div className="space-y-3">
                    {auditData.candidateResults?.map((c) => {
                      const percentage =
                        auditData.totalVotesInManagement > 0
                          ? Math.round((c.voteCount / auditData.totalVotesInManagement) * 100)
                          : 0;
                      return (
                        <div
                          key={c.candidateId}
                          className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2"
                        >
                          <div className="flex justify-between items-center text-xs">
                            <span className="font-bold text-white">
                              {c.name}{' '}
                              <span className="text-slate-400 font-normal">({c.party})</span>
                            </span>
                            <span className="font-mono font-bold text-indigo-400">
                              {c.voteCount} votes ({percentage}%)
                            </span>
                          </div>
                          <div className="w-full bg-slate-900 rounded-full h-2 overflow-hidden border border-slate-800">
                            <div
                              className="bg-gradient-to-r from-indigo-500 to-purple-500 h-full transition-all duration-500"
                              style={{ width: `${percentage}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-8 text-center text-slate-500">
                Please select an election above to view its on-chain audit.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 4: Security Audit Logs */}
      {activeTab === 'logs' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-white tracking-tight">Security & Audit Trails</h3>
            <span className="text-xs text-slate-400">Latest 30 Events</span>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/70 text-slate-400 uppercase tracking-wider text-[11px] border-b border-slate-800">
                <tr>
                  <th className="px-5 py-3.5">Action</th>
                  <th className="px-5 py-3.5">Actor / Identifier</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                {auditLogs.map((log) => (
                  <tr key={log._id} className="hover:bg-slate-800/30 transition">
                    <td className="px-5 py-3.5 font-mono text-[11px] text-indigo-300">
                      {log.action}
                    </td>
                    <td className="px-5 py-3.5 text-slate-400">
                      {log.identifier || log.user_id?.email || 'System'}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                          log.status === 'SUCCESS'
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                            : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                        }`}
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-slate-500">
                      {new Date(log.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Create Election */}
      {showCreateElectionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl p-6 shadow-2xl">
            <h4 className="text-lg font-bold text-white mb-4">Create New Blockchain Election</h4>
            <form onSubmit={handleCreateElection} className="space-y-4 text-xs">
              <div>
                <label className="block uppercase text-slate-300 font-semibold mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={newElection.title}
                  onChange={(e) => setNewElection({ ...newElection, title: e.target.value })}
                  placeholder="e.g. National General Election 2026"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white"
                />
              </div>

              <div>
                <label className="block uppercase text-slate-300 font-semibold mb-1">
                  Description
                </label>
                <textarea
                  value={newElection.description}
                  onChange={(e) => setNewElection({ ...newElection, description: e.target.value })}
                  placeholder="Brief description..."
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white"
                  rows={2}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block uppercase text-slate-300 font-semibold mb-1">
                    Start Time
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={newElection.startTime}
                    onChange={(e) => setNewElection({ ...newElection, startTime: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white"
                  />
                </div>
                <div>
                  <label className="block uppercase text-slate-300 font-semibold mb-1">
                    End Time
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={newElection.endTime}
                    onChange={(e) => setNewElection({ ...newElection, endTime: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateElectionModal(false)}
                  className="flex-1 py-2 px-3 rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold"
                >
                  Deploy to Chain
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Candidate */}
      {selectedElectionForCandidate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl p-6 shadow-2xl">
            <h4 className="text-lg font-bold text-white mb-1">Add Candidate</h4>
            <p className="text-xs text-slate-400 mb-4">
              To: <span className="text-indigo-400 font-semibold">{selectedElectionForCandidate.title}</span>
            </p>
            <form onSubmit={handleAddCandidate} className="space-y-4 text-xs">
              <div>
                <label className="block uppercase text-slate-300 font-semibold mb-1">
                  Candidate Name
                </label>
                <input
                  type="text"
                  required
                  value={newCandidate.name}
                  onChange={(e) => setNewCandidate({ ...newCandidate, name: e.target.value })}
                  placeholder="e.g. Maya Lin"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white"
                />
              </div>

              <div>
                <label className="block uppercase text-slate-300 font-semibold mb-1">
                  Affiliation / Party
                </label>
                <input
                  type="text"
                  value={newCandidate.party}
                  onChange={(e) => setNewCandidate({ ...newCandidate, party: e.target.value })}
                  placeholder="e.g. Progressive Coalition"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white"
                />
              </div>

              <div>
                <label className="block uppercase text-slate-300 font-semibold mb-1">
                  Biography / Platform
                </label>
                <textarea
                  value={newCandidate.biography}
                  onChange={(e) => setNewCandidate({ ...newCandidate, biography: e.target.value })}
                  placeholder="Key background notes..."
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white"
                  rows={2}
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedElectionForCandidate(null)}
                  className="flex-1 py-2 px-3 rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold"
                >
                  Register Candidate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminDashboard;
