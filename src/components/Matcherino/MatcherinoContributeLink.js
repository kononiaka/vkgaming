const MatcherinoContributeLink = ({ href, className = '' }) => {
    if (!href) {
        return null;
    }

    return (
        <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
            Contribute to Prize Pool
        </a>
    );
};

export default MatcherinoContributeLink;
