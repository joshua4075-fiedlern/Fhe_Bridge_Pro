pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract Fhe_Bridge_Pro is ZamaEthereumConfig {
    
    struct BridgeData {
        string token;                    
        euint32 encryptedAmount;        
        uint256 publicFee;          
        uint256 publicTimestamp;          
        string chain;            
        address sender;               
        uint256 blockNumber;             
        uint32 decryptedAmount; 
        bool isVerified; 
    }
    

    mapping(string => BridgeData) public bridgeData;
    
    string[] public bridgeIds;
    
    event BridgeDataCreated(string indexed bridgeId, address indexed sender);
    event DecryptionVerified(string indexed bridgeId, uint32 decryptedAmount);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createBridgeData(
        string calldata bridgeId,
        string calldata token,
        externalEuint32 encryptedAmount,
        bytes calldata inputProof,
        uint256 publicFee,
        uint256 publicTimestamp,
        string calldata chain
    ) external {
        require(bytes(bridgeData[bridgeId].token).length == 0, "Bridge data already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedAmount, inputProof)), "Invalid encrypted input");
        
        bridgeData[bridgeId] = BridgeData({
            token: token,
            encryptedAmount: FHE.fromExternal(encryptedAmount, inputProof),
            publicFee: publicFee,
            publicTimestamp: publicTimestamp,
            chain: chain,
            sender: msg.sender,
            blockNumber: block.number,
            decryptedAmount: 0,
            isVerified: false
        });
        
        FHE.allowThis(bridgeData[bridgeId].encryptedAmount);
        
        FHE.makePubliclyDecryptable(bridgeData[bridgeId].encryptedAmount);
        
        bridgeIds.push(bridgeId);
        
        emit BridgeDataCreated(bridgeId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata bridgeId, 
        bytes memory abiEncodedClearAmount,
        bytes memory decryptionProof
    ) external {
        require(bytes(bridgeData[bridgeId].token).length > 0, "Bridge data does not exist");
        require(!bridgeData[bridgeId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(bridgeData[bridgeId].encryptedAmount);
        
        FHE.checkSignatures(cts, abiEncodedClearAmount, decryptionProof);
        
        uint32 decodedAmount = abi.decode(abiEncodedClearAmount, (uint32));
        
        bridgeData[bridgeId].decryptedAmount = decodedAmount;
        bridgeData[bridgeId].isVerified = true;
        
        emit DecryptionVerified(bridgeId, decodedAmount);
    }
    
    function getEncryptedAmount(string calldata bridgeId) external view returns (euint32) {
        require(bytes(bridgeData[bridgeId].token).length > 0, "Bridge data does not exist");
        return bridgeData[bridgeId].encryptedAmount;
    }
    
    function getBridgeData(string calldata bridgeId) external view returns (
        string memory token,
        uint256 publicFee,
        uint256 publicTimestamp,
        string memory chain,
        address sender,
        uint256 blockNumber,
        bool isVerified,
        uint32 decryptedAmount
    ) {
        require(bytes(bridgeData[bridgeId].token).length > 0, "Bridge data does not exist");
        BridgeData storage data = bridgeData[bridgeId];
        
        return (
            data.token,
            data.publicFee,
            data.publicTimestamp,
            data.chain,
            data.sender,
            data.blockNumber,
            data.isVerified,
            data.decryptedAmount
        );
    }
    
    function getAllBridgeIds() external view returns (string[] memory) {
        return bridgeIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}