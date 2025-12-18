import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface BridgeData {
  id: string;
  name: string;
  encryptedValue: number;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue: number;
  sourceChain: string;
  targetChain: string;
  status: string;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [bridgeList, setBridgeList] = useState<BridgeData[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState({ visible: false, status: "pending", message: "" });
  const [newBridgeData, setNewBridgeData] = useState({ name: "", value: "", description: "", sourceChain: "Ethereum", targetChain: "Polygon" });
  const [selectedBridge, setSelectedBridge] = useState<BridgeData | null>(null);
  const [decrypting, setDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [operationHistory, setOperationHistory] = useState<string[]>([]);
  const [stats, setStats] = useState({ total: 0, encrypted: 0, verified: 0, active: 0 });
  const [faqOpen, setFaqOpen] = useState(false);

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting } = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  const chains = ["Ethereum", "Polygon", "Arbitrum", "Optimism", "Base", "Avalanche", "zkSync"];

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized) return;
      if (fhevmInitializing) return;
      try {
        setFhevmInitializing(true);
        await initialize();
        addHistory("FHEVM initialized successfully");
      } catch (error) {
        setTransactionStatus({ visible: true, status: "error", message: "FHEVM initialization failed" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };
    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };
    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setBridgeList([]);
        return;
      }
      const businessIds = await contract.getAllBusinessIds();
      const list: BridgeData[] = [];
      for (const businessId of businessIds) {
        try {
          const data = await contract.getBusinessData(businessId);
          list.push({
            id: businessId,
            name: data.name,
            encryptedValue: 0,
            publicValue1: Number(data.publicValue1) || 0,
            publicValue2: Number(data.publicValue2) || 0,
            description: data.description,
            creator: data.creator,
            timestamp: Number(data.timestamp),
            isVerified: data.isVerified,
            decryptedValue: Number(data.decryptedValue) || 0,
            sourceChain: chains[Number(data.publicValue1) % chains.length],
            targetChain: chains[Number(data.publicValue2) % chains.length],
            status: data.isVerified ? "Verified" : "Encrypted"
          });
        } catch (e) {
          console.error('Error loading bridge data:', e);
        }
      }
      setBridgeList(list);
      updateStats(list);
      addHistory(`Loaded ${list.length} bridge transactions`);
    } catch (e) {
      setTransactionStatus({ visible: true, status: "error", message: "Failed to load data" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setBridgeList([]);
    }
  };

  const updateStats = (list: BridgeData[]) => {
    setStats({
      total: list.length,
      encrypted: list.filter(item => !item.isVerified).length,
      verified: list.filter(item => item.isVerified).length,
      active: list.filter(item => Date.now()/1000 - item.timestamp < 86400).length
    });
  };

  const addHistory = (action: string) => {
    setOperationHistory(prev => [`${new Date().toLocaleTimeString()}: ${action}`, ...prev.slice(0, 9)]);
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet to create" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized) {
      setTransactionStatus({ visible: true, status: "error", message: "FHEVM initializing" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setShowCreate(true);
  };

  const createBridge = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    setCreating(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating bridge with FHE encryption" });
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      const value = parseInt(newBridgeData.value) || 0;
      const businessId = `bridge-${Date.now()}`;
      const encryptedResult = await encrypt(contractAddress, address, value);
      const tx = await contract.createBusinessData(
        businessId,
        newBridgeData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        chains.indexOf(newBridgeData.sourceChain),
        chains.indexOf(newBridgeData.targetChain),
        newBridgeData.description
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for transaction" });
      await tx.wait();
      setTransactionStatus({ visible: true, status: "success", message: "Bridge created successfully" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      await loadData();
      setShowCreate(false);
      setNewBridgeData({ name: "", value: "", description: "", sourceChain: "Ethereum", targetChain: "Polygon" });
      addHistory("Created new bridge transaction");
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed";
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreating(false); 
    }
  };

  const handleDecryptClick = async (bridge: BridgeData) => {
    if (!isConnected) {
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet to decrypt" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    if (!isInitialized) {
      setTransactionStatus({ visible: true, status: "error", message: "FHEVM not initialized" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    return await decryptData(bridge.id);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    setDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        setTransactionStatus({ visible: true, status: "success", message: "Data already verified" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
        return Number(businessData.decryptedValue) || 0;
      }
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption" });
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      await loadData();
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted and verified" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      addHistory("Decrypted bridge transaction");
      return Number(clearValue);
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ visible: true, status: "success", message: "Data is already verified" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
        await loadData();
        return null;
      }
      setTransactionStatus({ visible: true, status: "error", message: "Decryption failed" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setDecrypting(false); 
    }
  };

  const handleIsAvailable = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) throw new Error("No contract");
      const available = await contract.isAvailable();
      if (available) {
        setTransactionStatus({ visible: true, status: "success", message: "Contract is available" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
        addHistory("Checked contract availability");
      }
    } catch (e) {
      setTransactionStatus({ visible: true, status: "error", message: "Check failed" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const filteredBridges = bridgeList.filter(bridge => {
    const matchesSearch = bridge.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                         bridge.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesFilter = filterStatus === "all" || 
                         (filterStatus === "encrypted" && !bridge.isVerified) ||
                         (filterStatus === "verified" && bridge.isVerified);
    return matchesSearch && matchesFilter;
  });

  if (loading) return (
    <div className="loading-screen">
      <div className="metal-spinner"></div>
      <p>Initializing FHE Bridge...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">🔐</div>
          <h1>Fhe Bridge Pro</h1>
        </div>
        <div className="header-actions">
          <button onClick={handleIsAvailable} className="status-btn pulse">Check Status</button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>

      <div className="main-layout">
        <div className="center-panel">
          <div className="control-panel">
            <h2>FHE Cross-chain Bridge</h2>
            <p className="subtitle">Confidential token transfers with fully homomorphic encryption</p>
            
            <div className="bridge-controls">
              <div className="input-group">
                <input 
                  type="text" 
                  placeholder="Search bridges..." 
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="search-input"
                />
                <select 
                  value={filterStatus} 
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="filter-select"
                >
                  <option value="all">All Status</option>
                  <option value="encrypted">Encrypted</option>
                  <option value="verified">Verified</option>
                </select>
              </div>
              
              <button 
                onClick={handleCreateClick} 
                className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM initializing" : ""}
              >
                + New Bridge
              </button>
            </div>

            <div className="bridge-list">
              {filteredBridges.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">🔐</div>
                  <p>No bridge transactions found</p>
                  <button 
                    className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                    onClick={handleCreateClick}
                  >
                    {!isConnected ? "Connect Wallet to Create" : "Create First Bridge"}
                  </button>
                </div>
              ) : filteredBridges.map((bridge) => (
                <div 
                  className={`bridge-item ${bridge.isVerified ? 'verified' : 'encrypted'}`} 
                  key={bridge.id}
                  onClick={() => setSelectedBridge(bridge)}
                >
                  <div className="bridge-header">
                    <span className="bridge-name">{bridge.name}</span>
                    <span className={`bridge-status ${bridge.status.toLowerCase()}`}>{bridge.status}</span>
                  </div>
                  <div className="bridge-details">
                    <span>{bridge.sourceChain} → {bridge.targetChain}</span>
                    <span>Value: {bridge.isVerified ? bridge.decryptedValue : "🔒 Encrypted"}</span>
                  </div>
                  <div className="bridge-footer">
                    <span>By: {bridge.creator.substring(0, 6)}...{bridge.creator.substring(38)}</span>
                    <button 
                      className={`decrypt-btn ${bridge.isVerified ? 'verified' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDecryptClick(bridge);
                      }}
                      disabled={bridge.isVerified || decrypting || !isConnected}
                    >
                      {bridge.isVerified ? "✅ Verified" : "🔓 Decrypt"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="data-panel">
            <h3>Live Data Stream</h3>
            <div className="data-grid">
              <div className="data-card metal">
                <div className="data-icon">🌉</div>
                <div className="data-content">
                  <div className="data-value">{stats.total}</div>
                  <div className="data-label">Total Bridges</div>
                </div>
              </div>
              <div className="data-card metal">
                <div className="data-icon">🔐</div>
                <div className="data-content">
                  <div className="data-value">{stats.encrypted}</div>
                  <div className="data-label">Encrypted</div>
                </div>
              </div>
              <div className="data-card metal">
                <div className="data-icon">✅</div>
                <div className="data-content">
                  <div className="data-value">{stats.verified}</div>
                  <div className="data-label">Verified</div>
                </div>
              </div>
              <div className="data-card metal">
                <div className="data-icon">⚡</div>
                <div className="data-content">
                  <div className="data-value">{stats.active}</div>
                  <div className="data-label">Active (24h)</div>
                </div>
              </div>
            </div>

            <div className="history-panel">
              <h4>Operation History</h4>
              <div className="history-list">
                {operationHistory.map((item, index) => (
                  <div className="history-item" key={index}>
                    <span className="history-time">{item.split(':')[0]}</span>
                    <span className="history-action">{item.split(':').slice(1).join(':')}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="faq-panel">
              <div className="faq-header" onClick={() => setFaqOpen(!faqOpen)}>
                <h4>FHE Bridge FAQ</h4>
                <span className="faq-toggle">{faqOpen ? '−' : '+'}</span>
              </div>
              {faqOpen && (
                <div className="faq-content">
                  <div className="faq-item">
                    <div className="faq-question">What is FHE?</div>
                    <div className="faq-answer">Fully Homomorphic Encryption allows computations on encrypted data without decryption.</div>
                  </div>
                  <div className="faq-item">
                    <div className="faq-question">How does the bridge work?</div>
                    <div className="faq-answer">Assets are encrypted using FHE, transferred across chains, then decrypted by authorized parties.</div>
                  </div>
                  <div className="faq-item">
                    <div className="faq-question">Is my data private?</div>
                    <div className="faq-answer">All asset types, amounts, and addresses remain encrypted throughout the transfer.</div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {selectedBridge && (
          <div className="detail-panel">
            <div className="detail-header">
              <h3>Bridge Details</h3>
              <button onClick={() => setSelectedBridge(null)} className="close-btn">×</button>
            </div>
            <div className="detail-content">
              <div className="detail-section">
                <div className="detail-row">
                  <span>Name:</span>
                  <strong>{selectedBridge.name}</strong>
                </div>
                <div className="detail-row">
                  <span>Status:</span>
                  <span className={`status-badge ${selectedBridge.status.toLowerCase()}`}>{selectedBridge.status}</span>
                </div>
                <div className="detail-row">
                  <span>Route:</span>
                  <strong>{selectedBridge.sourceChain} → {selectedBridge.targetChain}</strong>
                </div>
                <div className="detail-row">
                  <span>Creator:</span>
                  <span>{selectedBridge.creator}</span>
                </div>
                <div className="detail-row">
                  <span>Time:</span>
                  <span>{new Date(selectedBridge.timestamp * 1000).toLocaleString()}</span>
                </div>
              </div>
              
              <div className="detail-section">
                <h4>FHE Encryption Status</h4>
                <div className="fhe-flow">
                  <div className="flow-step active">
                    <div className="step-icon">1</div>
                    <div className="step-label">Encrypted</div>
                  </div>
                  <div className="flow-arrow">→</div>
                  <div className="flow-step">
                    <div className="step-icon">2</div>
                    <div className="step-label">Transferred</div>
                  </div>
                  <div className="flow-arrow">→</div>
                  <div className="flow-step">
                    <div className="step-icon">3</div>
                    <div className="step-label">Decrypted</div>
                  </div>
                </div>
                
                <div className="data-display">
                  <div className="data-item">
                    <span>Encrypted Value:</span>
                    <div className="encrypted-value">🔐 FHE Encrypted</div>
                  </div>
                  {selectedBridge.isVerified && (
                    <div className="data-item">
                      <span>Decrypted Value:</span>
                      <div className="decrypted-value">{selectedBridge.decryptedValue}</div>
                    </div>
                  )}
                </div>
                
                {!selectedBridge.isVerified && isConnected && (
                  <button 
                    className="verify-btn pulse"
                    onClick={() => handleDecryptClick(selectedBridge)}
                    disabled={decrypting}
                  >
                    {decrypting ? "Decrypting..." : "🔓 Decrypt with FHE"}
                  </button>
                )}
              </div>
              
              <div className="detail-section">
                <h4>Description</h4>
                <p>{selectedBridge.description}</p>
              </div>
            </div>
          </div>
        )}
      </div>

      {showCreate && (
        <div className="modal-overlay">
          <div className="create-modal">
            <div className="modal-header">
              <h2>New Cross-chain Bridge</h2>
              <button onClick={() => setShowCreate(false)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label>Bridge Name</label>
                <input 
                  type="text" 
                  value={newBridgeData.name} 
                  onChange={(e) => setNewBridgeData({...newBridgeData, name: e.target.value})} 
                  placeholder="Enter bridge name..."
                />
              </div>
              <div className="form-group">
                <label>Asset Value (Integer)</label>
                <input 
                  type="number" 
                  value={newBridgeData.value} 
                  onChange={(e) => setNewBridgeData({...newBridgeData, value: e.target.value})} 
                  placeholder="Enter integer value..."
                  min="0"
                  step="1"
                />
                <div className="input-note">Will be encrypted with FHE</div>
              </div>
              <div className="form-group">
                <label>Source Chain</label>
                <select 
                  value={newBridgeData.sourceChain} 
                  onChange={(e) => setNewBridgeData({...newBridgeData, sourceChain: e.target.value})}
                >
                  {chains.map(chain => <option key={chain} value={chain}>{chain}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>Target Chain</label>
                <select 
                  value={newBridgeData.targetChain} 
                  onChange={(e) => setNewBridgeData({...newBridgeData, targetChain: e.target.value})}
                >
                  {chains.map(chain => <option key={chain} value={chain}>{chain}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>Description</label>
                <textarea 
                  value={newBridgeData.description} 
                  onChange={(e) => setNewBridgeData({...newBridgeData, description: e.target.value})} 
                  placeholder="Enter description..."
                  rows={3}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setShowCreate(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createBridge} 
                disabled={creating || isEncrypting || !newBridgeData.name || !newBridgeData.value} 
                className="submit-btn"
              >
                {creating || isEncrypting ? "Encrypting..." : "Create Bridge"}
              </button>
            </div>
          </div>
        </div>
      )}

      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="metal-spinner small"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;